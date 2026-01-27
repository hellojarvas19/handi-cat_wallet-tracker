# Handi Cat Wallet Tracker - Architecture Analysis

## 1. Project Purpose & Core Functionality

**Handi Cat** is a **real-time Solana wallet tracking Telegram bot** that monitors blockchain transactions and notifies users via Telegram when tracked wallets perform DeFi activities.

### Core Features:
- **Real-time wallet tracking** - Monitors Solana wallets using WebSocket subscriptions to RPC logs
- **DeFi transaction detection** - Identifies swaps on Raydium, Jupiter, Pump.fun, and PumpSwap (Pump AMM)
- **SOL transfers tracking** - Detects native SOL transfers between addresses
- **Rich notifications** - Provides token symbols, amounts, market cap, holdings percentage, and links to trading bots/charts
- **Subscription-based monetization** - Tiered plans (Free, Hobby, Pro, Whale) with wallet limits
- **Group chat support** - Can be added to Telegram groups for shared tracking

---

## 2. Tech Stack

| Layer | Technology |
|-------|------------|
| **Runtime** | Node.js 14.x |
| **Language** | TypeScript 5.5 |
| **Database** | PostgreSQL with Prisma ORM 5.16 |
| **Blockchain** | Solana Web3.js 1.94, Raydium SDK |
| **Bot Framework** | node-telegram-bot-api 0.66 |
| **HTTP Server** | Express 4.19 |
| **Task Scheduling** | node-cron 3.0 |
| **Package Manager** | pnpm 9.15 |

---

## 3. Architecture & Folder Structure

```
src/
├── main.ts                    # Application entry point, initializes all services
├── bot/
│   ├── commands/              # Telegram command handlers (/add, /delete, /start, etc.)
│   ├── handlers/              # Callback query & specialized handlers
│   └── messages/              # Message templates for bot responses
├── config/
│   ├── bot-menus.ts           # Telegram inline keyboard configurations
│   ├── bot-middleware.ts      # Group chat validation, user checks
│   ├── program-ids.ts         # Solana program IDs for DEX detection
│   └── wallet-pool.ts         # In-memory wallet subscription state
├── constants/
│   ├── banned-wallets.ts      # Set of flagged/banned wallet addresses
│   ├── handi-cat.ts           # Bot configuration constants
│   └── pricing.ts             # Subscription plan limits & fees
├── lib/
│   ├── track-wallets.ts       # Wallet subscription lifecycle management
│   ├── watch-transactions.ts  # WebSocket log listener & message dispatch
│   ├── valid-transactions.ts  # Transaction filtering by DEX program ID
│   ├── rate-limit.ts          # TPS-based spam protection
│   ├── payments.ts            # SOL payment processing for subscriptions
│   ├── cron-jobs.ts           # Scheduled tasks (billing, price updates)
│   ├── token-utils.ts         # Token metadata & balance utilities
│   └── user-plan.ts           # Plan limit calculations
├── markets/
│   ├── pump-market-curve.ts   # Pump.fun bonding curve calculations
│   └── token-market-price.ts  # Token price & market cap fetching
├── parsers/
│   └── transaction-parser.ts  # Solana transaction parsing logic
├── providers/
│   ├── prisma.ts              # Prisma client singleton
│   ├── solana.ts              # RPC connection pool management
│   └── telegram.ts            # Bot instance (webhook/polling)
├── repositories/
│   └── prisma/                # Data access layer (User, Wallet, Subscription, Group)
└── types/                     # TypeScript interfaces & types
```

---

## 4. Key Modules & Data Flow

### 4.1 Application Initialization Flow

```
main.ts
  └── new Main()
        ├── Express server setup (webhook endpoint)
        ├── Bot command handlers registration
        ├── CronJobs initialization (billing, SOL price)
        └── TrackWallets.setupWalletWatcher('initial')
              └── Load all wallets from DB → WatchTransaction.watchSocket()
```

### 4.2 Real-Time Transaction Monitoring Flow

```
[Solana RPC WebSocket]
       │
       ▼
WatchTransaction.watchSocket()
  └── onLogs(walletPublicKey) callback
        │
        ├── ValidTransactions.isRelevantTransaction(logs)
        │     └── Checks for Pump.fun, Jupiter, Raydium, PumpSwap program IDs
        │
        ├── RateLimit.txPerSecondCap() - Spam protection
        │
        ├── getParsedTransaction() - Fetch full TX details
        │
        └── TransactionParser.parseDefiTransaction() / parseSolTransfer()
              │
              └── SendTransactionMsgHandler → bot.sendMessage() to all subscribed users
```

### 4.3 Wallet Management Flow

```
User: /add <wallet>
  └── AddCommand.add()
        ├── Validate wallet format (Base58, on-curve)
        ├── Check plan limits (getUserPlanWallets)
        ├── PrismaWalletRepository.create()
        └── TrackWallets.setupWalletWatcher('create', walletId)
              └── Add to WalletPool.wallets + start new onLogs subscription
```

### 4.4 Payment & Subscription Flow

```
User: /upgrade → upgrade_pro
  └── UpgradePlanHandler.upgradePlan()
        └── Payments.chargeSubscription(userId, 'PRO')
              ├── Check user's personal wallet balance
              ├── Create & sign SOL transfer transaction
              ├── sendTransaction() to Handi Cat wallet
              └── PrismaSubscriptionRepository.updateUserSubscription()
```

---

## 5. Database Schema Overview

| Model | Purpose |
|-------|---------|
| **User** | Telegram user profile, personal SOL wallet (keypair stored!) |
| **Wallet** | Unique tracked wallet addresses |
| **UserWallet** | Many-to-many join table with status (ACTIVE/PAUSED/BANNED) |
| **UserSubscription** | Plan tier & billing period |
| **Promotion** | One-time purchasable upgrades |
| **Group** | Telegram group chat registrations |

### Key Relationships:
- User ↔ Wallet: Many-to-many via UserWallet
- User → UserSubscription: One-to-one
- User → Group: One-to-many

---

## 6. Dependencies & External Services

### Critical External Dependencies:
1. **Helius RPC** - Primary WebSocket connection for `onLogs` subscriptions
2. **Multiple RPC Endpoints** - Load-balanced connections for transaction fetching
3. **CoinGecko API** - SOL price fetching (with RPC fallback)
4. **Telegram Bot API** - Webhook/polling for bot interactions

### Key NPM Packages:
- `@solana/web3.js` - Blockchain interactions
- `@raydium-io/raydium-sdk` - Raydium pool data
- `@metaplex-foundation/mpl-token-metadata` - Token metadata parsing
- `node-telegram-bot-api` - Telegram bot framework
- `p-limit` - Concurrency control for message sending

---

## 7. Potential Risks & Issues

### 7.1 Security Concerns (CRITICAL)

| Issue | Location | Severity |
|-------|----------|----------|
| **Private keys stored in database** | `User.personalWalletPrivKey` | 🔴 Critical |
| **Private keys in Base64** | `payments.ts:273` | 🔴 Critical |
| **No encryption at rest** | Prisma schema | 🔴 Critical |

**Recommendation:** Use a Hardware Security Module (HSM), encrypted vault (e.g., HashiCorp Vault), or derive keys from user-controlled seeds rather than storing raw private keys.

### 7.2 Architectural Bottlenecks

| Issue | Impact | Location |
|-------|--------|----------|
| **In-memory wallet pool** | State lost on restart | `wallet-pool.ts` |
| **Single Helius connection** | Single point of failure | `solana.ts:22` |
| **No connection pooling for DB** | Potential connection exhaustion | `prisma.ts` |
| **Synchronous wallet iteration** | Slow startup with many wallets | `watch-transactions.ts:37` |

### 7.3 Code Smells & Technical Debt

| Issue | Location | Description |
|-------|----------|-------------|
| **Large commented-out blocks** | `track-wallets.ts:82-145` | Dead code cluttering the file |
| **God class** | `TransactionParser` (467 lines) | Single class handles all DEX parsing |
| **Repeated type assertions** | `transaction-parser.ts` | Multiple `as any` casts |
| **Hardcoded magic numbers** | `transaction-parser.ts:107,110,128` | Index-based balance lookups |
| **Typo in interface** | `currenHoldingPercentage` | Missing 't' in "current" |
| **No retry for Telegram messages** | `watch-transactions.ts:206-209` | Silent failure on send errors |
| **Inefficient duplicate check** | `watch-transactions.ts:196-198` | O(n²) deduplication |

### 7.4 Missing Features & Gaps

| Gap | Impact |
|-----|--------|
| **No test suite** | `package.json` has placeholder test script |
| **No graceful shutdown** | Subscriptions not cleaned up on SIGTERM |
| **No health check endpoint** | Difficult to monitor in production |
| **No request rate limiting** | Vulnerable to Telegram webhook abuse |
| **No database migrations for indexes** | Missing indexes on frequently queried fields |

### 7.5 Reliability Concerns

| Concern | Details |
|---------|---------|
| **RPC connection drops** | No automatic reconnection for `logConnection` |
| **Memory leaks** | `walletTransactions` Map never cleaned up |
| **Race conditions** | `setupWalletWatcher` has no mutex/locking |
| **Unbounded message queue** | `p-limit(20)` may still overwhelm Telegram API |

---

## 8. Recommendations

### Immediate Actions:
1. **Encrypt private keys** at rest using AES-256 with a separate key management service
2. **Add graceful shutdown** handler to clean up WebSocket subscriptions
3. **Implement health check** endpoint at `/health`
4. **Remove dead code** in `track-wallets.ts`

### Short-term Improvements:
1. **Refactor `TransactionParser`** into strategy pattern per DEX
2. **Add Redis/Memcached** for wallet pool state persistence
3. **Implement WebSocket reconnection** logic with exponential backoff
4. **Add structured logging** (e.g., Pino, Winston) with log levels

### Long-term Architecture:
1. **Message queue** (e.g., BullMQ) for transaction processing
2. **Separate worker processes** for parsing and notification
3. **Database read replicas** for query scalability
4. **Comprehensive test suite** with integration tests for parsers

---

## 9. Summary

Handi Cat is a well-structured Telegram bot for Solana wallet tracking with a clear separation of concerns (commands, handlers, repositories). The core real-time tracking functionality using Solana WebSocket subscriptions is sound.

**Strengths:**
- Clean modular architecture
- Comprehensive DEX support
- Effective spam protection via TPS limiting
- Tiered subscription model

**Critical Issues:**
- Private key storage in plaintext
- In-memory state vulnerable to restarts
- No automated testing

The project is functional for its purpose but requires security hardening and reliability improvements before production scaling.
