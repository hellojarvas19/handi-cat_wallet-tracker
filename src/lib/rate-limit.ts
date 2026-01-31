import { Connection, PublicKey } from '@solana/web3.js'

import { SubscriptionPlan } from '@prisma/client'
import { MAX_FREE_DAILY_MESSAGES } from '../constants/pricing'

import { RateLimitMessages } from '../bot/messages/rate-limit-messages'
import { TxPerSecondCapInterface } from '../types/general-interfaces'
import { MAX_5_MIN_TXS_ALLOWED, MAX_TPS_ALLOWED, MAX_TPS_FOR_BAN, WALLET_SLEEP_TIME } from '../constants/handi-cat'
import { PrismaWalletRepository } from '../repositories/prisma/wallet'
import { BANNED_WALLETS } from '../constants/banned-wallets'
import { RpcConnectionManager } from '../providers/solana'
import { WalletPool } from '../config/wallet-pool'

export class RateLimit {
  private prismaWalletRepository: PrismaWalletRepository
  // Track active timeouts for cleanup
  private activeTimeouts: Map<string, NodeJS.Timeout> = new Map()

  constructor(private subscriptions: Map<string, number>) {
    // Use singleton instance to reduce memory allocations
    this.prismaWalletRepository = PrismaWalletRepository.getInstance()
  }

  /**
   * Clear a specific timeout for a wallet
   */
  public clearWalletTimeout(walletAddress: string): void {
    const timeout = this.activeTimeouts.get(walletAddress)
    if (timeout) {
      clearTimeout(timeout)
      this.activeTimeouts.delete(walletAddress)
    }
  }

  /**
   * Clear all active timeouts
   */
  public clearAllTimeouts(): void {
    for (const [address, timeout] of this.activeTimeouts) {
      clearTimeout(timeout)
    }
    this.activeTimeouts.clear()
  }

  public async last5MinutesTxs(walletAddress: string) {
    const currentTime = Date.now()

    // Calculate the time 5 minutes ago
    const fiveMinutesAgo = currentTime - 1 * 60 * 1000

    const signatures = await RpcConnectionManager.getRandomConnection().getSignaturesForAddress(
      new PublicKey(walletAddress),
      {
        limit: MAX_5_MIN_TXS_ALLOWED,
      },
    )

    // Filter the transactions that occurred in the last 5 minutes
    const recentTransactions = signatures.filter((signatureInfo) => {
      const transactionTime = signatureInfo.blockTime! * 1000 // Convert seconds to milliseconds
      return transactionTime >= fiveMinutesAgo
    })

    return recentTransactions.length
  }

  public async txPerSecondCap({ bot, excludedWallets, wallet, walletData }: TxPerSecondCapInterface): Promise<boolean> {
    walletData.count++
    const elapsedTime = (Date.now() - walletData.startTime) / 1000 // seconds

    if (elapsedTime >= 1) {
      const tps = walletData.count / elapsedTime
      console.log(`TPS for wallet ${wallet.address}: ${tps.toFixed(2)}`)

      if (tps >= MAX_TPS_FOR_BAN) {
        // Use WalletPool methods for banned wallets
        WalletPool.banWallet(wallet.address)
        excludedWallets.set(wallet.address, true)
        console.log(`Wallet ${wallet.address} has been banned.`)
        BANNED_WALLETS.add(wallet.address)
        for (const user of wallet.userWallets) {
          this.prismaWalletRepository.pauseUserWalletSpam(wallet.id, 'BANNED') // update database
          bot.sendMessage(user.userId, RateLimitMessages.walletWasBanned(wallet.address), { parse_mode: 'HTML' })
        }
      }

      if (tps >= MAX_TPS_ALLOWED) {
        WalletPool.banWallet(wallet.address)
        excludedWallets.set(wallet.address, true)
        console.log(`Wallet ${wallet.address} excluded for 2 hours due to high TPS.`)

        for (const user of wallet.userWallets) {
          this.prismaWalletRepository.pauseUserWalletSpam(wallet.id, 'SPAM_PAUSED') // update database
          bot.sendMessage(user.userId, RateLimitMessages.walletWasPaused(wallet.address), { parse_mode: 'HTML' })
        }

        // Clear any existing timeout for this wallet
        this.clearWalletTimeout(wallet.address)

        // Track the timeout for proper cleanup
        const timeoutId = setTimeout(async () => {
          // Remove from tracking
          this.activeTimeouts.delete(wallet.address)

          WalletPool.unbanWallet(wallet.address)
          excludedWallets.delete(wallet.address)

          for (const user of wallet.userWallets) {
            const walletUpdated = await this.prismaWalletRepository.resumeUserWallet(user.userId, wallet.id) // update database
            if (!walletUpdated) return
            bot.sendMessage(user.userId, RateLimitMessages.walletWasResumed(wallet.address), {
              parse_mode: 'HTML',
            })
          }

          console.log(`Wallet ${wallet.address} re-included after 2 hours.`)
        }, WALLET_SLEEP_TIME)

        // Store timeout reference for cleanup
        this.activeTimeouts.set(wallet.address, timeoutId)

        // Stop processing for this wallet
        return true
      }

      // Reset for next interval
      walletData.count = 0
      walletData.startTime = Date.now()
    }

    return false
  }

  public async dailyMessageLimit(messagesToday: number, userPlan: SubscriptionPlan) {
    if (userPlan === 'FREE' && messagesToday >= MAX_FREE_DAILY_MESSAGES) {
      return { dailyLimitReached: true }
    }
  }
}
