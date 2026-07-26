const Redis = require('ioredis')

let redis = null

/**
 * 获取 Redis 实例（懒加载单例）
 */
const getRedis = () => {
    if (!redis) {
        redis = new Redis({
            host: process.env.REDIS_HOST || 'localhost',
            port: process.env.REDIS_PORT || 6379,
            // 连接失败时不退出进程，降级运行
            maxRetriesPerRequest: 3,
            retryStrategy(times) {
                if (times > 3) {
                    console.warn('[Redis] 连接失败，已重试3次，放弃重连。refresh token 功能将不可用。')
                    return null // 停止重试
                }
                return Math.min(times * 200, 2000)
            }
        })

        redis.on('connect', () => {
            console.log('[Redis] 连接成功')
        })

        redis.on('error', err => {
            console.warn('[Redis] 连接异常:', err.message)
        })
    }
    return redis
}

module.exports = {
    getRedis
}
