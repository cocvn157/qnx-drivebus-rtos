/*
 * QnxDriveBus — AUTOSAR E2E Profile 5 Guard for QNX Neutrino 8.0
 * Implements CRC-16-CCITT (poly 0x1021, init 0xFFFF) and 8-bit alive counter
 * wraparound validation for ASIL-D brake-by-wire CAN-FD frames.
 *
 * Target: QNX SDP 8.0 (qcc -Vgcc_ntoaarch64le / gcc_ntox86_64)
 */

#include <stdint.h>
#include <stddef.h>
#include <stdbool.h>
#include <stdio.h>

typedef enum {
    E2E_P5_OK = 0,
    E2E_P5_ERR_CRC = 1,
    E2E_P5_ERR_REPEATED_COUNTER = 2,
    E2E_P5_ERR_SEQUENCE_SLIP = 3
} e2e_p5_status_t;

typedef struct {
    uint16_t can_id;
    uint16_t data_id;
    uint8_t  last_counter;
    bool     initialized;
    uint32_t ok_count;
    uint32_t fault_count;
} e2e_p5_channel_state_t;

static uint16_t crc16_ccitt_step(uint16_t crc, uint8_t byte) {
    crc ^= (uint16_t)((uint16_t)byte << 8);
    for (int bit = 0; bit < 8; ++bit) {
        if ((crc & 0x8000U) != 0U) {
            crc = (uint16_t)(((crc << 1) ^ 0x1021U) & 0xFFFFU);
        } else {
            crc = (uint16_t)((crc << 1) & 0xFFFFU);
        }
    }
    return crc;
}

uint16_t e2e_profile5_compute_crc16(
    const uint8_t *payload,
    size_t payload_len,
    uint8_t alive_counter,
    uint16_t data_id
) {
    uint16_t crc = 0xFFFFU;
    if (payload != NULL) {
        for (size_t i = 0; i < payload_len; ++i) {
            crc = crc16_ccitt_step(crc, payload[i]);
        }
    }
    crc = crc16_ccitt_step(crc, alive_counter);
    crc = crc16_ccitt_step(crc, (uint8_t)(data_id & 0xFFU));
    crc = crc16_ccitt_step(crc, (uint8_t)((data_id >> 8) & 0xFFU));
    return (uint16_t)(crc & 0xFFFFU);
}

e2e_p5_status_t e2e_profile5_verify(
    e2e_p5_channel_state_t *state,
    const uint8_t *payload,
    size_t payload_len,
    uint8_t alive_counter,
    uint16_t received_crc16,
    uint8_t max_delta
) {
    if (state == NULL) {
        return E2E_P5_ERR_CRC;
    }

    uint16_t expected_crc = e2e_profile5_compute_crc16(
        payload,
        payload_len,
        alive_counter,
        state->data_id
    );

    if (expected_crc != received_crc16) {
        state->fault_count += 1U;
        return E2E_P5_ERR_CRC;
    }

    if (!state->initialized) {
        state->initialized = true;
        state->last_counter = alive_counter;
        state->ok_count += 1U;
        return E2E_P5_OK;
    }

    uint8_t delta = (uint8_t)((alive_counter - state->last_counter) & 0xFFU);
    state->last_counter = alive_counter;

    if (delta == 0U) {
        state->fault_count += 1U;
        return E2E_P5_ERR_REPEATED_COUNTER;
    }

    if (delta > max_delta) {
        state->fault_count += 1U;
        return E2E_P5_ERR_SEQUENCE_SLIP;
    }

    state->ok_count += 1U;
    return E2E_P5_OK;
}
