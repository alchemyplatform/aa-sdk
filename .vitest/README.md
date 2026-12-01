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

Optional env vars (everything falls back to the previous hardcoded keys when unset):

- `TEST_SIGNER_PRIVATE_KEY`: main signer used by `client.e2e.test.ts`. When set, the inline snapshots of the default signer's counterfactual addresses are skipped (the addresses are still checked to be valid).
- `TEST_7702_SIGNER_PRIVATE_KEY`: signer for the 7702 sponsored-send case.
- `TEST_ERC20_PAYMASTER_PRIVATE_KEY`: signer for the ERC-20 paymaster suite (required, as before).

Smoke profile: tests tagged `[smoke]` in their name are a fast subset (account request, capabilities, message and typed-data signing, one sponsored send, one Solana prepare). Run it with:

```bash
vitest run --config ../../.vitest/vitest.e2e.config.ts -t "\[smoke\]"
```

Add `[smoke]` to a test's name to include it. To print the selection without running it, use the `list` subcommand with the same config and filter:

```bash
vitest list --config ../../.vitest/vitest.e2e.config.ts -t "\[smoke\]"
```
