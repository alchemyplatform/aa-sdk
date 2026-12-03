import { describe, it, expect, beforeAll } from "vitest";
import {
  createSolanaTestClient,
  noopTransferCall,
} from "./__tests__/e2eHelpers.js";
import type { SolanaSmartWalletClient } from "./types.js";
import type { SolanaSendCallsParams } from "./actions/solana/sendCalls.js";
import type { SolanaWaitForCallsStatusResult } from "./actions/solana/waitForCallsStatus.js";

type SendVariant = (
  client: SolanaSmartWalletClient,
  input: SolanaSendCallsParams,
) => Promise<SolanaWaitForCallsStatusResult>;

const sendVariants: SendVariant[] = [
  // sendCalls (high-level)
  async (client, input) => {
    const result = await client.sendCalls(input);
    expect(result.id).toBeDefined();
    return client.waitForCallsStatus({ id: result.id });
  },
  // prepareCalls → signPreparedCalls → sendPreparedCalls
  async (client, input) => {
    const prepared = await client.prepareCalls(input);
    const signed = await client.signPreparedCalls(prepared);
    const result = await client.sendPreparedCalls(signed);
    expect(result.id).toBeDefined();
    return client.waitForCallsStatus({ id: result.id });
  },
];

describe("Solana Client E2E Tests", () => {
  let client: SolanaSmartWalletClient;

  beforeAll(async () => {
    client = await createSolanaTestClient();
  });

  it.each(sendVariants)(
    "should successfully send a Solana transaction with paymaster",
    async (sendVariant) => {
      const result = await sendVariant(client, {
        calls: [noopTransferCall(client.solanaAccount)],
      });

      expect(result.status).toBe("success");
    },
    60_000,
  );

  it.each(sendVariants)(
    "should handle consecutive sends",
    async (sendVariant) => {
      const result1 = await sendVariant(client, {
        calls: [noopTransferCall(client.solanaAccount)],
      });
      expect(result1.status).toBe("success");

      const result2 = await sendVariant(client, {
        calls: [noopTransferCall(client.solanaAccount)],
      });
      expect(result2.status).toBe("success");
    },
    90_000,
  );

  it("should successfully get calls status after send", async () => {
    const { id } = await client.sendCalls({
      calls: [noopTransferCall(client.solanaAccount)],
    });

    const status = await client.getCallsStatus({ id });
    expect(["pending", "success"]).toContain(status.status);

    const finalStatus = await client.waitForCallsStatus({ id });
    expect(finalStatus.status).toBe("success");
    expect(finalStatus.receipts).toBeDefined();
  }, 60_000);

  it("signPreparedCalls produces an ed25519 signature", async () => {
    const prepared = await client.prepareCalls({
      calls: [noopTransferCall(client.solanaAccount)],
    });
    const signed = await client.signPreparedCalls(prepared);

    expect(signed.type).toBe("solana-transaction-v0");
    expect(signed.signature.type).toBe("ed25519");
    expect(signed.signature.data).toBeTruthy();
  }, 60_000);
});
