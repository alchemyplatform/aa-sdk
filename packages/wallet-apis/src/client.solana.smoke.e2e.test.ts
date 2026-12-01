import { beforeAll, describe, expect, it } from "vitest";
import {
  createSolanaTestClient,
  noopTransferCall,
} from "./__tests__/e2eHelpers.js";
import type { SolanaSmartWalletClient } from "./types.js";

// Fast subset of the Solana e2e suite. Run with: vitest run --config ../../.vitest/vitest.e2e.config.ts smoke.e2e
describe("Solana Client smoke E2E Tests", () => {
  let client: SolanaSmartWalletClient;

  beforeAll(async () => {
    client = await createSolanaTestClient();
  });

  it("prepareCalls returns a solana-transaction-v0 type", async () => {
    const prepared = await client.prepareCalls({
      calls: [noopTransferCall(client.solanaAccount)],
    });

    expect(prepared.type).toBe("solana-transaction-v0");
    expect(prepared.signatureRequest.type).toBe("solana_signTransaction");
    expect(prepared.signatureRequest.data).toMatch(/^0x/);
    expect(prepared.data.version).toBe("0");
    expect(prepared.data.signer).toBeDefined();
    expect(prepared.data.compiledTransaction).toMatch(/^0x/);
  }, 60_000);
});
