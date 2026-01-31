import { WalletWithUsers } from '../types/swap-types'

// Configuration for memory limits
const MAX_BANNED_WALLETS = 10000
const BANNED_WALLET_TTL = 24 * 60 * 60 * 1000 // 24 hours

interface BannedWalletEntry {
  banned: boolean
  timestamp: number
}

export class WalletPool {
  static subscriptions = new Map<string, number>()
  static wallets: WalletWithUsers[] = []
  private static _bannedWallets = new Map<string, BannedWalletEntry>()

  /**
   * Get banned wallets map (for backward compatibility)
   */
  static get bannedWallets(): Map<string, boolean> {
    // Return a proxy-like object that maintains backward compatibility
    const proxy = new Map<string, boolean>()
    for (const [key, value] of this._bannedWallets) {
      proxy.set(key, value.banned)
    }
    return proxy
  }

  /**
   * Check if a wallet is banned
   */
  static isBanned(address: string): boolean {
    const entry = this._bannedWallets.get(address)
    if (!entry) return false

    // Check if expired
    if (Date.now() - entry.timestamp > BANNED_WALLET_TTL) {
      this._bannedWallets.delete(address)
      return false
    }

    return entry.banned
  }

  /**
   * Ban a wallet with timestamp for expiration
   */
  static banWallet(address: string): void {
    // Enforce max size limit - remove oldest entries if needed
    if (this._bannedWallets.size >= MAX_BANNED_WALLETS) {
      this.cleanupBannedWallets()
    }

    this._bannedWallets.set(address, {
      banned: true,
      timestamp: Date.now(),
    })
  }

  /**
   * Unban a wallet
   */
  static unbanWallet(address: string): boolean {
    return this._bannedWallets.delete(address)
  }

  /**
   * Clean up expired banned wallet entries
   */
  static cleanupBannedWallets(): number {
    const now = Date.now()
    let cleaned = 0

    for (const [address, entry] of this._bannedWallets) {
      if (now - entry.timestamp > BANNED_WALLET_TTL) {
        this._bannedWallets.delete(address)
        cleaned++
      }
    }

    // If still over limit, remove oldest entries
    if (this._bannedWallets.size >= MAX_BANNED_WALLETS) {
      const entries = Array.from(this._bannedWallets.entries())
      entries.sort((a, b) => a[1].timestamp - b[1].timestamp)

      const toRemove = entries.slice(0, Math.floor(MAX_BANNED_WALLETS * 0.2)) // Remove oldest 20%
      for (const [address] of toRemove) {
        this._bannedWallets.delete(address)
        cleaned++
      }
    }

    console.log(`Cleaned up ${cleaned} expired banned wallet entries`)
    return cleaned
  }

  /**
   * Remove a wallet from the tracking pool
   */
  static removeWallet(address: string): boolean {
    const index = this.wallets.findIndex((w) => w.address === address)
    if (index !== -1) {
      this.wallets.splice(index, 1)
      return true
    }
    return false
  }

  /**
   * Clear all banned wallets
   */
  static clearBannedWallets(): void {
    this._bannedWallets.clear()
  }

  /**
   * Get memory statistics
   */
  static getStats(): {
    walletsCount: number
    subscriptionsCount: number
    bannedWalletsCount: number
  } {
    return {
      walletsCount: this.wallets.length,
      subscriptionsCount: this.subscriptions.size,
      bannedWalletsCount: this._bannedWallets.size,
    }
  }

  /**
   * Full cleanup - removes all data
   */
  static fullCleanup(): void {
    this.wallets = []
    this.subscriptions.clear()
    this._bannedWallets.clear()
  }
}
