/**
 * Simple LRU (Least Recently Used) Cache implementation
 * Used to cache frequently accessed data like token info to reduce memory and RPC calls
 */
export class LRUCache<K, V> {
  private cache: Map<K, { value: V; expiry: number }>
  private maxSize: number
  private defaultTTL: number

  /**
   * @param maxSize Maximum number of items in the cache
   * @param defaultTTL Default time-to-live in milliseconds (default: 5 minutes)
   */
  constructor(maxSize: number = 1000, defaultTTL: number = 5 * 60 * 1000) {
    this.cache = new Map()
    this.maxSize = maxSize
    this.defaultTTL = defaultTTL
  }

  /**
   * Get a value from the cache
   */
  get(key: K): V | undefined {
    const item = this.cache.get(key)

    if (!item) {
      return undefined
    }

    // Check if expired
    if (Date.now() > item.expiry) {
      this.cache.delete(key)
      return undefined
    }

    // Move to end (most recently used)
    this.cache.delete(key)
    this.cache.set(key, item)

    return item.value
  }

  /**
   * Set a value in the cache
   * @param ttl Optional custom TTL for this entry
   */
  set(key: K, value: V, ttl?: number): void {
    // Delete existing entry if present
    if (this.cache.has(key)) {
      this.cache.delete(key)
    }

    // Evict oldest entries if at capacity
    while (this.cache.size >= this.maxSize) {
      const firstKey = this.cache.keys().next().value
      if (firstKey !== undefined) {
        this.cache.delete(firstKey)
      } else {
        break
      }
    }

    const expiry = Date.now() + (ttl ?? this.defaultTTL)
    this.cache.set(key, { value, expiry })
  }

  /**
   * Check if key exists and is not expired
   */
  has(key: K): boolean {
    const item = this.cache.get(key)
    if (!item) return false

    if (Date.now() > item.expiry) {
      this.cache.delete(key)
      return false
    }

    return true
  }

  /**
   * Delete a specific key
   */
  delete(key: K): boolean {
    return this.cache.delete(key)
  }

  /**
   * Clear expired entries
   */
  cleanup(): number {
    const now = Date.now()
    let cleaned = 0

    for (const [key, item] of this.cache) {
      if (now > item.expiry) {
        this.cache.delete(key)
        cleaned++
      }
    }

    return cleaned
  }

  /**
   * Clear all entries
   */
  clear(): void {
    this.cache.clear()
  }

  /**
   * Get current cache size
   */
  get size(): number {
    return this.cache.size
  }

  /**
   * Get cache statistics
   */
  getStats(): { size: number; maxSize: number } {
    return {
      size: this.cache.size,
      maxSize: this.maxSize,
    }
  }
}

/**
 * Global token info cache instance
 * Used across the application to cache token metadata
 */
export const tokenInfoCache = new LRUCache<string, any>(500, 10 * 60 * 1000) // 500 items, 10 min TTL

/**
 * Global token mint address cache
 * Used to cache mint address lookups
 */
export const tokenMintCache = new LRUCache<string, string>(1000, 30 * 60 * 1000) // 1000 items, 30 min TTL

/**
 * Global token balance cache (shorter TTL as balances change frequently)
 */
export const tokenBalanceCache = new LRUCache<string, string>(500, 60 * 1000) // 500 items, 1 min TTL
