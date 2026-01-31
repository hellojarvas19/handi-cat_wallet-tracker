/**
 * Shared instances module
 * Provides singleton instances of utility classes to reduce memory allocations
 */

import { Connection } from '@solana/web3.js'
import { RpcConnectionManager } from '../providers/solana'
import { TokenUtils } from './token-utils'
import { TokenMarketPrice } from '../markets/token-market-price'

/**
 * Shared TokenUtils instance pool
 * Uses a pool to handle concurrent requests while limiting total instances
 */
class TokenUtilsPool {
  private instances: TokenUtils[] = []
  private currentIndex = 0
  private readonly poolSize = 5

  constructor() {
    // Pre-create a pool of instances
    for (let i = 0; i < this.poolSize; i++) {
      this.instances.push(new TokenUtils(RpcConnectionManager.getRandomConnection()))
    }
  }

  /**
   * Get a TokenUtils instance from the pool (round-robin)
   */
  getInstance(): TokenUtils {
    const instance = this.instances[this.currentIndex]
    this.currentIndex = (this.currentIndex + 1) % this.poolSize
    return instance
  }

  /**
   * Refresh all instances with new connections
   */
  refresh(): void {
    this.instances = []
    for (let i = 0; i < this.poolSize; i++) {
      this.instances.push(new TokenUtils(RpcConnectionManager.getRandomConnection()))
    }
    this.currentIndex = 0
  }
}

/**
 * Shared TokenMarketPrice instance pool
 */
class TokenMarketPricePool {
  private instances: TokenMarketPrice[] = []
  private currentIndex = 0
  private readonly poolSize = 5

  constructor() {
    for (let i = 0; i < this.poolSize; i++) {
      this.instances.push(new TokenMarketPrice(RpcConnectionManager.getRandomConnection()))
    }
  }

  getInstance(): TokenMarketPrice {
    const instance = this.instances[this.currentIndex]
    this.currentIndex = (this.currentIndex + 1) % this.poolSize
    return instance
  }

  refresh(): void {
    this.instances = []
    for (let i = 0; i < this.poolSize; i++) {
      this.instances.push(new TokenMarketPrice(RpcConnectionManager.getRandomConnection()))
    }
    this.currentIndex = 0
  }
}

// Export singleton pools
export const tokenUtilsPool = new TokenUtilsPool()
export const tokenMarketPricePool = new TokenMarketPricePool()

/**
 * Get a shared TokenUtils instance
 */
export function getSharedTokenUtils(): TokenUtils {
  return tokenUtilsPool.getInstance()
}

/**
 * Get a shared TokenMarketPrice instance
 */
export function getSharedTokenMarketPrice(): TokenMarketPrice {
  return tokenMarketPricePool.getInstance()
}

/**
 * Refresh all shared instances (call when RPC connections are reset)
 */
export function refreshSharedInstances(): void {
  tokenUtilsPool.refresh()
  tokenMarketPricePool.refresh()
}
