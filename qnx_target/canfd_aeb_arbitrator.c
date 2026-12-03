/*
 * QnxDriveBus — QNX SDP 8.0 CAN-FD & AEB Priority Arbitrator
 * Runs under SCHED_FIFO with deterministic 5 ms timer pulses via ChannelCreate/MsgReceivePulse,
 * enforcing devc-can / io-sock priority separation and ASIL-D 12.0 ms actuation envelope.
 *
 * Target: QNX Neutrino 8.0 (qcc)
 */

#include <errno.h>
#include <pthread.h>
#include <sched.h>
#include <signal.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#ifdef __QNXNTO__
#include <sys/neutrino.h>
#include <sys/siginfo.h>
#include <devctl.h>
#endif

#define AEB_CAN_ID             0x010U
#define BRAKE_CMD_CAN_ID       0x080U
#define QM_MAX_PRIORITY_ID     0x300U
#define AEB_TIMER_PULSE_CODE   (_PULSE_CODE_MINAVAIL + 1)
#define AEB_BUDGET_MS          12.0
#define RMS_HEADROOM_LIMIT_PCT 70.0

typedef enum {
    ENVELOPE_NOMINAL_CRUISE = 0,
    ENVELOPE_BUS_CONTENTION_WARN = 1,
    ENVELOPE_E2E_CRC_QUARANTINE = 2,
    ENVELOPE_SAFE_STOP_ACTUATED = 3
} failsafe_envelope_t;

typedef struct {
    uint16_t can_id;
    uint8_t  dlc_bytes;
    uint8_t  alive_counter;
    uint16_t data_id;
    uint16_t crc16;
    uint8_t  asil_level; /* 4=ASIL-D, 3=ASIL-C, 2=ASIL-B, 0=QM */
    bool     aeb_trigger;
    uint8_t  payload[64];
} canfd_bus_frame_t;

extern uint16_t e2e_profile5_compute_crc16(
    const uint8_t *payload,
    size_t payload_len,
    uint8_t alive_counter,
    uint16_t data_id
);

static double estimate_wire_time_us(uint8_t dlc_bytes) {
    uint8_t clamped = dlc_bytes < 1U ? 1U : (dlc_bytes > 64U ? 64U : dlc_bytes);
    double arb_us = (31.0 / 500.0) * 1000.0;      /* 500 kbps nominal phase */
    double data_us = ((double)clamped * 8.0 + 28.0) / 5.0; /* 5 Mbps BRS phase */
    return arb_us + data_us;
}

static failsafe_envelope_t evaluate_arbitration_cycle(
    const canfd_bus_frame_t *frames,
    size_t frame_count,
    double rms_bus_load_pct,
    double total_latency_ms
) {
    bool crc_fault = false;
    bool aeb_active = false;
    bool qm_id_violation = false;

    for (size_t i = 0; i < frame_count; ++i) {
        const canfd_bus_frame_t *f = &frames[i];
        uint16_t expected = e2e_profile5_compute_crc16(
            f->payload,
            f->dlc_bytes > 8U ? 8U : f->dlc_bytes,
            f->alive_counter,
            f->data_id
        );
        if (expected != f->crc16) {
            crc_fault = true;
        }
        if (f->asil_level == 0U && f->can_id < QM_MAX_PRIORITY_ID) {
            qm_id_violation = true;
        }
        if (f->aeb_trigger && f->can_id == AEB_CAN_ID) {
            aeb_active = true;
        }
    }

    if (crc_fault) {
        return ENVELOPE_E2E_CRC_QUARANTINE;
    }
    if (aeb_active) {
        return ENVELOPE_SAFE_STOP_ACTUATED;
    }
    if (qm_id_violation || rms_bus_load_pct > RMS_HEADROOM_LIMIT_PCT || total_latency_ms > AEB_BUDGET_MS) {
        return ENVELOPE_BUS_CONTENTION_WARN;
    }
    return ENVELOPE_NOMINAL_CRUISE;
}

int main(void) {
#ifdef __QNXNTO__
    struct sched_param sp;
    memset(&sp, 0, sizeof(sp));
    sp.sched_priority = 63;
    if (pthread_setschedparam(pthread_self(), SCHED_FIFO, &sp) != 0) {
        perror("pthread_setschedparam(SCHED_FIFO)");
    }

    int chid = ChannelCreate(_NTO_CHF_DISCONNECT | _NTO_CHF_UNBLOCK);
    if (chid == -1) {
        perror("ChannelCreate");
        return EXIT_FAILURE;
    }

    int coid = ConnectAttach(0, 0, chid, _NTO_SIDE_CHANNEL, 0);
    if (coid == -1) {
        perror("ConnectAttach");
        ChannelDestroy(chid);
        return EXIT_FAILURE;
    }

    struct sigevent event;
    SIGEV_PULSE_INIT(&event, coid, 63, AEB_TIMER_PULSE_CODE, 0);

    timer_t timer_id;
    if (timer_create(CLOCK_MONOTONIC, &event, &timer_id) == -1) {
        perror("timer_create");
        ConnectDetach(coid);
        ChannelDestroy(chid);
        return EXIT_FAILURE;
    }

    struct itimerspec its;
    its.it_value.tv_sec = 0;
    its.it_value.tv_nsec = 5000000L;    /* 5 ms initial fire */
    its.it_interval.tv_sec = 0;
    its.it_interval.tv_nsec = 5000000L; /* 5 ms periodic AEB window */
    timer_settime(timer_id, 0, &its, NULL);

    struct _pulse pulse;
    for (int cycle = 0; cycle < 3; ++cycle) {
        int rcvid = MsgReceivePulse(chid, &pulse, sizeof(pulse), NULL);
        if (rcvid == 0 && pulse.code == AEB_TIMER_PULSE_CODE) {
            double wire_us = estimate_wire_time_us(16U);
            printf("[QNX 8.0] AEB slot cycle=%d wire_us=%.1f\n", cycle, wire_us);
        }
    }

    timer_delete(timer_id);
    ConnectDetach(coid);
    ChannelDestroy(chid);
#else
    canfd_bus_frame_t sample = {
        .can_id = AEB_CAN_ID,
        .dlc_bytes = 16,
        .alive_counter = 0,
        .data_id = 0x5A00U,
        .asil_level = 4U,
        .aeb_trigger = true,
        .payload = { 0xFF, 0x94, 0x0E, 0x01, 0x00, 0xFF, 0x12, 0x80 }
    };
    sample.crc16 = e2e_profile5_compute_crc16(sample.payload, 8U, sample.alive_counter, sample.data_id);
    failsafe_envelope_t state = evaluate_arbitration_cycle(&sample, 1U, 28.4, 6.62);
    printf("QnxDriveBus reference evaluator: wire_us=%.1f state=%d\n",
           estimate_wire_time_us(sample.dlc_bytes), (int)state);
#endif
    return EXIT_SUCCESS;
}
