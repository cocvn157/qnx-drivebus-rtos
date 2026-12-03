# QnxDriveBus — QNX SDP 8.0 Target Build (aarch64le & x86_64)
# Requires sourced QNX SDP 8.0 environment: source ~/qnx800/qnxsdp-env.sh

CC       ?= qcc
VARIANT  ?= gcc_ntoaarch64le
CFLAGS   := -V$(VARIANT) -O2 -Wall -Wextra -std=c11
LDFLAGS  := -V$(VARIANT)

TARGET   := canfd_aeb_arbitrator
SRCS     := canfd_aeb_arbitrator.c e2e_profile5_guard.c

.PHONY: all aarch64 x86_64 clean

all: $(TARGET)

$(TARGET): $(SRCS)
	$(CC) $(CFLAGS) $(SRCS) -o $(TARGET) $(LDFLAGS)

aarch64:
	$(MAKE) VARIANT=gcc_ntoaarch64le

x86_64:
	$(MAKE) VARIANT=gcc_ntox86_64

clean:
	rm -f $(TARGET) *.o
