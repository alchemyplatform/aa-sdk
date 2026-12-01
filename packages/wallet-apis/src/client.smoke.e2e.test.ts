import { vi } from "vitest";
import { isAddress, zeroAddress } from "viem";
import {
  createEvmTestClients,
  givenTypedData,
  sendVariants,
  usingDefaultSigner,
} from "./__tests__/e2eHelpers.js";

// Fast subset of the e2e suite. Run with: vitest run --config ../../.vitest/vitest.e2e.config.ts smoke.e2e
describe("Client smoke E2E Tests", () => {
  const { client, publicClient } = createEvmTestClients();

  it("should successfully get & caches a counterfactual address", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const account = await client.requestAccount();
    expect(isAddress(account.address)).toBe(true);
    if (usingDefaultSigner) {
      expect(account.address).toMatchInlineSnapshot(
        `"0x76E765e80FFAC96ac10Aa8908a8267A3B80d606D"`,
      );
    }

    const accountAgain = await client.requestAccount();
    expect(accountAgain).toEqual(account);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    fetchSpy.mockRestore();
  });

  it("should successfully get capabilities", async () => {
    const account = await client.requestAccount(); // Ensure account is known
    const capabilities = await client.getCapabilities({
      account,
    });
    expect(capabilities).toMatchObject({
      atomic: { status: "supported" },
      eip7702Auth: { supported: true },
      gasParamsOverride: { supported: true },
      nonceOverride: { supported: true },
      paymaster: { supported: true },
      permissions: {
        keyTypes: ["secp256k1"],
        permissionTypes: [
          "native-token-transfer",
          "erc20-token-transfer",
          "gas-limit",
          "contract-access",
          "account-functions",
          "functions-on-all-contracts",
          "functions-on-contract",
          "root",
        ],
        signerTypes: ["keys"],
        supported: true,
      },
    });

    // These capabilities are expected after next wallet server release — warn if missing
    if (!("experimental_dataSuffix" in capabilities)) {
      console.warn("[capabilities] experimental_dataSuffix not available");
    }
    if (!("stateOverride" in capabilities)) {
      console.warn("[capabilities] stateOverride not available");
    }
  });

  it("can correctly sign a message using sma-b account", async () => {
    const account = await client.requestAccount();
    const message = "hello world";
    const signature = await client.signMessage({
      message,
      account,
    });
    const isValid = await publicClient.verifyMessage({
      address: account.address,
      message: "hello world",
      signature,
    });
    expect(isValid).toBe(true);
  });

  it("can correctly sign a message using default 7702 account", async () => {
    const message = "hello world";
    const signature = await client.signMessage({
      message,
    });
    const isValid = await publicClient.verifyMessage({
      address: client.account.address,
      message: "hello world",
      signature,
    });
    expect(isValid).toBe(true);
  });

  it("can correctly sign typed data using sma-b account", async () => {
    const account = await client.requestAccount();
    const signature = await client.signTypedData({
      ...givenTypedData,
      account,
    });
    const isValid = await publicClient.verifyTypedData({
      ...givenTypedData,
      signature,
      address: account.address,
    });
    expect(isValid).toBe(true);
  });

  it("can correctly sign typed data using default 7702 account", async () => {
    const signature = await client.signTypedData(givenTypedData);
    const isValid = await publicClient.verifyTypedData({
      ...givenTypedData,
      signature,
      address: client.account.address,
    });
    expect(isValid).toBe(true);
  });

  it.each(sendVariants)(
    "should successfully send a UO with paymaster",
    async (sendVariant) => {
      const account = await client.requestAccount();

      const result = await sendVariant(client, {
        calls: [{ to: zeroAddress, value: 0n }],
        account,
        capabilities: {
          paymaster: {
            policyId: process.env.TEST_PAYMASTER_POLICY_ID!,
          },
        },
      });

      expect(result.status).toBe("success");
    },
    60_000,
  );
});
