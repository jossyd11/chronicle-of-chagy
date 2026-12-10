#!/usr/bin/env bash
# Builds and deploys the Time Market program to Solana devnet.
#   scripts/deploy-market.sh <payer-keypair.json> [program-keypair.json]
# Needs the Solana CLI. The payer needs a few devnet SOL (faucet.solana.com).
# Keep the program keypair: it is what lets you upgrade at the same address.
set -euo pipefail
cd "$(dirname "$0")/../onchain"
payer="$(realpath "${1:?usage: deploy-market.sh <payer-keypair.json> [program-keypair.json]}")"
mkdir -p keys
program="${2:-keys/chagy_market-keypair.json}"
[ -f "$program" ] || solana-keygen new --no-bip39-passphrase --silent --outfile "$program"
id="$(solana-keygen pubkey "$program")"
sed -i.bak "s/^declare_id!(\".*\");/declare_id!(\"$id\");/" programs/chagy-market/src/lib.rs
rm programs/chagy-market/src/lib.rs.bak
cargo build-sbf --manifest-path programs/chagy-market/Cargo.toml
solana program deploy target/deploy/chagy_market.so --program-id "$program" --keypair "$payer" --url devnet
echo
echo "Deployed. Set this for the web build (Netlify environment variable), then redeploy the site:"
echo "VITE_MARKET_PROGRAM_ID=$id"
