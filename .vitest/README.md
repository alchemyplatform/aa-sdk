# Vitest Testing Infrastructure

This directory contains the testing infrastructure for this repo using Vitest.

## Prerequisites

### Anvil Installation

To run the tests in this project, you need to have **Anvil** installed. Anvil is part of the Foundry toolchain and is used as a local Ethereum node for testing.

#### Install via Foundryup (Recommended)

The easiest way to install Anvil is through Foundryup, the official installer for the Foundry toolchain.

1. **Install Foundryup:**

   ```bash
   curl -L https://foundry.paradigm.xyz | bash
   ```

2. **Install the latest stable version:**
   ```bash
   foundryup
   ```

This will install `forge`, `cast`, `anvil`, and `chisel` binaries.

#### Verify Installation

Check that Anvil is installed correctly:

```bash
anvil --version
```

For complete installation instructions and troubleshooting, visit the official Foundry documentation:
**https://getfoundry.sh/introduction/installation/**

## Running Tests

Once Anvil is installed, you can run the tests using:

```bash
pnpm test
```

The test infrastructure will automatically start and manage Anvil instances as needed.

## wallet-apis E2E tests

Run from `packages/wallet-apis`:

```bash
vitest run --config ../../.vitest/vitest.e2e.config.ts
```

Required env vars (no keys are committed; a missing or empty value fails the run with a message naming the variable):

- `TEST_SIGNER_PRIVATE_KEY`: main signer used by `client.e2e.test.ts` and `client.smoke.e2e.test.ts`.
- `TEST_7702_SIGNER_PRIVATE_KEY`: signer for the 7702 sponsored-send case.
- `TEST_ERC20_PAYMASTER_PRIVATE_KEY`: signer for the ERC-20 paymaster suite.

Create each key fresh, for example with `cast wallet new`, and never reuse a known or previously committed key. Keys that were committed in this repo's history must be treated as compromised.

Smoke profile: a fast subset lives in dedicated `*.smoke.e2e.test.ts` files (account request, capabilities, message and typed-data signing, one sponsored send, one Solana prepare). These are moved out of the main files, so the full run executes every case exactly once. Select the subset by path:

```bash
vitest run --config ../../.vitest/vitest.e2e.config.ts smoke.e2e
```

To print the selection without running it, use the `list` subcommand with the same filter:

```bash
vitest list --config ../../.vitest/vitest.e2e.config.ts smoke.e2e
```

Shared client setup for the smoke and full files is in `packages/wallet-apis/src/__tests__/e2eHelpers.ts`.
