// Direct Solana RPC cross-check of mint/freeze authority.
// The SPL mint account layout starts with two COption<Pubkey> fields:
// mint authority (bytes 0-35), supply (36-43), decimals (44),
// isInitialized (45), freeze authority (46-81). A COption tag of 0 means
// "none", which for an authority means revoked. This reads the chain itself
// so the report does not rely on a single data provider for the two most
// important flags. Read-only JSON-RPC, no signing, no wallet.
'use strict';

function parseMintAccount(base64Data) {
  const buf = Buffer.from(base64Data, 'base64');
  if (buf.length < 82) return null;
  const mintTag = buf.readUInt32LE(0);
  const freezeTag = buf.readUInt32LE(46);
  return {
    mintAuthorityLive: mintTag !== 0,
    freezeAuthorityLive: freezeTag !== 0,
    decimals: buf[44],
    isInitialized: buf[45] !== 0,
  };
}

async function fetchMintAuthorities(address, rpcUrl, fetchImpl = fetch, timeoutMs = 4000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetchImpl(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0', id: 1, method: 'getAccountInfo',
        params: [address, { encoding: 'base64', commitment: 'confirmed' }],
      }),
      signal: ctrl.signal,
    });
    if (!r.ok) throw new Error('Solana RPC ' + r.status);
    const j = await r.json();
    const data = j?.result?.value?.data;
    if (!Array.isArray(data) || typeof data[0] !== 'string') return null;
    return parseMintAccount(data[0]);
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { parseMintAccount, fetchMintAuthorities };
