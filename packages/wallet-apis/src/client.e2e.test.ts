import {
  isAddress,
  encodeFunctionData,
  erc20Abi,
  zeroAddress,
  type Address,
  type Hex,
} from "viem";
import type { UserOperation } from "viem/account-abstraction";
import {
  getCallsStatus,
  getCapabilities,
  sendCalls,
  signMessage,
  signTypedData,
  waitForCallsStatus,
} from "viem/actions";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { arbitrumSepolia, baseSepolia } from "viem/chains";
import { createSmartWalletClient } from "./client.js";
import { apiTransport } from "./__tests__/setup.js";
import {
  createEvmTestClients,
  mustGetEnv,
  GIVEN_TYPED_DATA,
  deriveAccountId,
  sendVariants,
} from "./__tests__/e2eHelpers.js";
import { getAction } from "viem/utils";

describe("Client E2E Tests", () => {
  const { client, publicClient, signer } = createEvmTestClients();
  it("should derive the same counterfactual address from a fresh client", async () => {
    const account = await client.requestAccount();

    const { client: freshClient } = createEvmTestClients();
    const freshAccount = await freshClient.requestAccount();

    expect(isAddress(freshAccount.address)).toBe(true);
    expect(freshAccount.address).toBe(account.address);
  });

  it("should successfully request account with different salt", async () => {
    const account = await client.requestAccount({
      id: deriveAccountId(signer.address, "salt-0x1"),
      creationHint: { salt: "0x1" },
    });

    expect(isAddress(account.address)).toBe(true);
  });

  it("should not cache account if different inputs provided", async () => {
    const account = await client.requestAccount();
    const account2 = await client.requestAccount({
      id: deriveAccountId(signer.address, "salt-0x2"),
      creationHint: { salt: "0x2" },
    });

    expect(account.address).not.toEqual(account2.address);
  });

  it("can correctly sign a message with a different account", async () => {
    const account = await client.requestAccount({
      id: deriveAccountId(signer.address, "salt-0x1"),
      creationHint: { salt: "0x1" },
    });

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

  it("can correctly sign typed data with a different account", async () => {
    const account = await client.requestAccount({
      id: deriveAccountId(signer.address, "salt-0x1"),
      creationHint: { salt: "0x1" },
    });

    const signature = await client.signTypedData({
      ...GIVEN_TYPED_DATA,
      account,
    });

    const isValid = await publicClient.verifyTypedData({
      ...GIVEN_TYPED_DATA,
      signature,
      address: account.address,
    });
    expect(isValid).toBe(true);
  });

  it.each(sendVariants)(
    "should successfully drop and replace a UO with repeat calls",
    async (sendVariant) => {
      const account = await client.requestAccount();
      const result1 = await sendVariant(client, {
        calls: [{ to: zeroAddress, value: 0n }],
        account,
        capabilities: {
          paymaster: {
            policyId: process.env.TEST_PAYMASTER_POLICY_ID!,
          },
        },
      });

      expect(result1.status).toBe("success");

      const result2 = await sendVariant(client, {
        calls: [{ to: zeroAddress, value: 0n }],
        account,
        capabilities: {
          paymaster: {
            policyId: process.env.TEST_PAYMASTER_POLICY_ID!,
          },
        },
      });

      expect(result2.status).toBe("success");
    },
    90_000,
  );

  it.each(sendVariants)(
    "should successfully send a UO with paymaster using 7702",
    async (sendVariant) => {
      const _signer = privateKeyToAccount(
        mustGetEnv("TEST_7702_SIGNER_PRIVATE_KEY") as Hex,
      );

      const _client = createSmartWalletClient({
        transport: apiTransport,
        chain: arbitrumSepolia,
        signer: _signer,
      });

      const account = await _client.requestAccount({
        creationHint: {
          accountType: "7702",
        },
      });
      expect(account.address).toBe(_signer.address);

      const result = await sendVariant(_client, {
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

  it.each(sendVariants)(
    "should successfully create a session with grantPermissions and send a UO",
    async (sendVariant) => {
      const account = await client.requestAccount();

      const sessionKey = privateKeyToAccount(generatePrivateKey());

      const permissions = await client.grantPermissions({
        account,
        expirySec: Math.floor(Date.now() / 1000) + 60 * 60,
        key: {
          publicKey: sessionKey.address,
          type: "secp256k1",
        },
        permissions: [{ type: "root" }],
      });

      const sessionKeyClient = createSmartWalletClient({
        transport: apiTransport,
        chain: arbitrumSepolia,
        signer: sessionKey,
      });

      const result = await sendVariant(sessionKeyClient, {
        calls: [{ to: zeroAddress, value: 0n }],
        account,
        capabilities: {
          paymaster: {
            policyId: process.env.TEST_PAYMASTER_POLICY_ID!,
          },
          permissions,
        },
      });

      expect(result.status).toBe("success");
    },
    60_000,
  );

  describe("ERC-20 Paymaster Tests", () => {
    const USDC_BASE_SEPOLIA =
      "0x036CbD53842c5426634e7929541eC2318f3dCF7e" as const;
    const ERC20_PAYMASTER_ADDRESS = process.env
      .TEST_ERC20_PAYMASTER_ADDRESS! as Address;
    const HALF_DOLLAR_USDC = 500_000n; // $0.50 USDC (6 decimals)

    const erc20Signer = privateKeyToAccount(
      mustGetEnv("TEST_ERC20_PAYMASTER_PRIVATE_KEY") as Hex,
    );
    const erc20Client = createSmartWalletClient({
      transport: apiTransport,
      chain: baseSepolia,
      signer: erc20Signer,
    });

    afterEach(async () => {
      // Reset paymaster approval to 0 using gas-sponsored paymaster
      const { id } = await erc20Client.sendCalls({
        calls: [
          {
            to: USDC_BASE_SEPOLIA,
            data: encodeFunctionData({
              abi: erc20Abi,
              functionName: "approve",
              args: [ERC20_PAYMASTER_ADDRESS, 0n],
            }),
          },
        ],
        capabilities: {
          paymaster: { policyId: process.env.TEST_PAYMASTER_POLICY_ID! },
        },
      });
      const result = await erc20Client.waitForCallsStatus({ id });
      expect(result.status).toBe("success");
    }, 60_000);

    it("should send a UO with post-op ERC-20 paymaster", async () => {
      const { id } = await erc20Client.sendCalls({
        calls: [{ to: zeroAddress, value: 0n }],
        capabilities: {
          paymaster: {
            policyId: process.env.TEST_ERC20_POSTOP_POLICY_ID!,
            erc20: {
              tokenAddress: USDC_BASE_SEPOLIA,
              postOpSettings: {
                autoApprove: {
                  below: HALF_DOLLAR_USDC,
                  amount: HALF_DOLLAR_USDC,
                },
              },
            },
          },
        },
      });
      const result = await erc20Client.waitForCallsStatus({ id });
      expect(result.status).toBe("success");
    }, 60_000);

    it("should send a UO with pre-op ERC-20 paymaster", async () => {
      const { id } = await erc20Client.sendCalls({
        calls: [{ to: zeroAddress, value: 0n }],
        capabilities: {
          paymaster: {
            policyId: process.env.TEST_ERC20_PREOP_POLICY_ID!,
            erc20: {
              tokenAddress: USDC_BASE_SEPOLIA,
              preOpSettings: {
                autoPermit: {
                  below: HALF_DOLLAR_USDC,
                  amount: HALF_DOLLAR_USDC,
                },
              },
            },
          },
        },
      });
      const result = await erc20Client.waitForCallsStatus({ id });
      expect(result.status).toBe("success");
    }, 60_000);

    it("should send a UO with exact approval ERC-20 paymaster", async () => {
      const { id } = await erc20Client.sendCalls({
        calls: [{ to: zeroAddress, value: 0n }],
        capabilities: {
          paymaster: {
            policyId: process.env.TEST_ERC20_POSTOP_POLICY_ID!,
            erc20: {
              tokenAddress: USDC_BASE_SEPOLIA,
              postOpSettings: {
                autoApprove: true,
              },
            },
          },
        },
      });
      const result = await erc20Client.waitForCallsStatus({ id });
      expect(result.status).toBe("success");
    }, 60_000);
  });

  describe("undelegateAccount", () => {
    it("should prepare, sign, and send an undelegation on base sepolia", async () => {
      // Use a fresh signer on base sepolia (staging-only feature).
      const _signer = privateKeyToAccount(generatePrivateKey());

      const _client = createSmartWalletClient({
        transport: apiTransport,
        chain: baseSepolia,
        signer: _signer,
        paymaster: {
          policyId: process.env.TEST_BSO_POLICY_ID!,
        },
      });

      // First, delegate via a 7702 sendCalls so there's a delegation to remove.
      const account = await _client.requestAccount({
        creationHint: { accountType: "7702" },
      });
      expect(account.address).toBe(_signer.address);

      const sendResult = await _client.sendCalls({
        calls: [{ to: zeroAddress, value: 0n }],
        account,
        capabilities: {
          paymaster: {
            policyId: process.env.TEST_PAYMASTER_POLICY_ID!,
          },
        },
      });
      const sendStatus = await _client.waitForCallsStatus({
        id: sendResult.id,
      });
      expect(sendStatus.status).toBe("success");

      // Now undelegate.
      const undelegateResult = await _client.undelegateAccount();
      expect(undelegateResult.id).toBeDefined();

      const undelegateStatus = await _client.waitForCallsStatus({
        id: undelegateResult.id,
      });
      expect(undelegateStatus.status).toBe("success");
    }, 120_000);
  });

  describe("viem action compatibility", () => {
    it("can use viem's sendCalls and waitForCallsStatus actions via getAction", async () => {
      const account = await client.requestAccount();

      const { id: callId } = await getAction(
        client,
        sendCalls,
        "sendCalls",
      )({
        calls: [{ to: zeroAddress, value: 0n }],
        account,
        capabilities: {
          paymaster: { policyId: process.env.TEST_PAYMASTER_POLICY_ID! },
        },
      });

      expect(callId).toBeDefined();
      expect(typeof callId).toBe("string");

      const result = await getAction(
        client,
        waitForCallsStatus,
        "waitForCallsStatus",
      )({ id: callId });
      expect(result.status).toBe("success");
    }, 60_000);

    it("can use viem's signMessage action via getAction", async () => {
      const account = await client.requestAccount();
      const message = "hello from viem action";

      const signature = await getAction(
        client,
        signMessage,
        "signMessage",
      )({
        message,
        account,
      });

      const isValid = await publicClient.verifyMessage({
        address: account.address,
        message,
        signature,
      });
      expect(isValid).toBe(true);
    });

    it("can use viem's signTypedData action via getAction", async () => {
      const account = await client.requestAccount();

      const signature = await getAction(
        client,
        signTypedData,
        "signTypedData",
      )({
        ...GIVEN_TYPED_DATA,
        account,
      });

      const isValid = await publicClient.verifyTypedData({
        ...GIVEN_TYPED_DATA,
        signature,
        address: account.address,
      });
      expect(isValid).toBe(true);
    });

    it("can use viem's getCapabilities action via getAction", async () => {
      const account = await client.requestAccount();

      const capabilities = await getAction(
        client,
        getCapabilities,
        "getCapabilities",
      )({ account });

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

    it("prepareCalls returns a UO satisfying viem's UserOperation type", async () => {
      const account = await client.requestAccount();

      const preparedCalls = await client.prepareCalls({
        calls: [{ to: zeroAddress, value: 0n }],
        account,
        capabilities: {
          paymaster: { policyId: process.env.TEST_PAYMASTER_POLICY_ID! },
        },
      });

      expect(preparedCalls.type).toMatch(/^user-operation-v0(60|70)$/);

      // Compile-time type check: prepared UO data + dummy signature is assignable to viem's UserOperation
      if (preparedCalls.type === "user-operation-v060") {
        const _uo: UserOperation<"0.6"> = {
          ...preparedCalls.data,
          signature: "0x",
        };
        expect(typeof _uo.sender).toBe("string");
        expect(typeof _uo.nonce).toBe("bigint");
        expect(typeof _uo.callGasLimit).toBe("bigint");
      } else if (preparedCalls.type === "user-operation-v070") {
        const _uo: UserOperation<"0.7"> = {
          ...preparedCalls.data,
          signature: "0x",
        };
        expect(typeof _uo.sender).toBe("string");
        expect(typeof _uo.nonce).toBe("bigint");
        expect(typeof _uo.callGasLimit).toBe("bigint");
      }
    });

    it("sendPreparedCalls sends a UO satisfying viem's UserOperation type", async () => {
      const account = await client.requestAccount();

      const preparedCalls = await client.prepareCalls({
        calls: [{ to: zeroAddress, value: 0n }],
        account,
        capabilities: {
          paymaster: { policyId: process.env.TEST_PAYMASTER_POLICY_ID! },
        },
      });

      const signedCalls = await client.signPreparedCalls(preparedCalls);

      expect(signedCalls.type).toMatch(/^user-operation-v0(60|70)$/);

      // Compile-time type check: signed UO data is assignable to viem's UserOperation.
      // No manual narrowing needed — SignPreparedCallsResult guarantees secp256k1 hex signature.
      if (signedCalls.type === "user-operation-v060") {
        const _uo: UserOperation<"0.6"> = {
          ...signedCalls.data,
          signature: signedCalls.signature.data,
        };
        expect(_uo.signature).toMatch(/^0x/);
        expect(_uo.signature.length).toBeGreaterThan(2);
      } else if (signedCalls.type === "user-operation-v070") {
        const _uo: UserOperation<"0.7"> = {
          ...signedCalls.data,
          signature: signedCalls.signature.data,
        };
        expect(_uo.signature).toMatch(/^0x/);
        expect(_uo.signature.length).toBeGreaterThan(2);
      }

      const result = await client.sendPreparedCalls(signedCalls);
      expect(result.id).toBeDefined();

      const status = await client.waitForCallsStatus({ id: result.id });
      expect(status.status).toBe("success");
    }, 60_000);

    it("can use viem's getCallsStatus action via getAction", async () => {
      const account = await client.requestAccount();

      const { id: callId } = await getAction(
        client,
        sendCalls,
        "sendCalls",
      )({
        calls: [{ to: zeroAddress, value: 0n }],
        account,
        capabilities: {
          paymaster: { policyId: process.env.TEST_PAYMASTER_POLICY_ID! },
        },
      });

      // Check status immediately after sending — should be pending or already confirmed
      const initialResult = await getAction(
        client,
        getCallsStatus,
        "getCallsStatus",
      )({ id: callId });
      expect(initialResult.status).toMatch(/^(pending|confirmed|success)$/);

      // Wait for confirmation
      await getAction(
        client,
        waitForCallsStatus,
        "waitForCallsStatus",
      )({ id: callId });

      // After waiting, status should be success
      const finalResult = await getAction(
        client,
        getCallsStatus,
        "getCallsStatus",
      )({ id: callId });
      expect(finalResult.status).toBe("success");
      expect(finalResult.receipts).toBeDefined();
    }, 60_000);
  });
});
