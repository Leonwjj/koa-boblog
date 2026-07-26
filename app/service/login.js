const { AdminDao } = require('@dao/admin')
const { UserDao } = require('@dao/user')
const { generateToken, generateRefreshToken } = require('@core/util')
const { Auth } = require('@middlewares/auth')
const { getRedis } = require('@core/redis')

/**
 * 将时间字符串（如 "30m", "7d", "1h"）转换为秒数
 */
const parseExpiresIn = str => {
    if (!str) return 60 * 30 // 默认 30 分钟
    const match = str.match(/^(\d+)\s*(s|m|h|d)$/)
    if (!match) return 60 * 30
    const num = parseInt(match[1], 10)
    const unit = match[2]
    const multipliers = { s: 1, m: 60, h: 3600, d: 86400 }
    return num * (multipliers[unit] || 60)
}

class LoginManager {
    // 管理员登录（双 token）
    static async adminLogin(params) {
        const { email, password } = params
        // 验证账号密码是否正确
        const [err, admin] = await AdminDao.verify(email, password)
        if (err) return [err, null]

        // 生成 access token
        const accessToken = generateToken(admin.id, Auth.ADMIN)

        // 生成 refresh token 并存入 Redis
        const refreshToken = generateRefreshToken()
        const refreshKey = `refresh_token:admin:${refreshToken}`
        const ttl = parseExpiresIn(process.env.REFRESH_EXPIRES_IN || '7d')

        try {
            const redis = getRedis()
            await redis.setex(refreshKey, ttl, JSON.stringify({ admin_id: admin.id }))
        } catch (redisErr) {
            // Redis 不可用时只返回 access token（降级模式）
            console.warn('[Login] Redis 不可用，跳过 refresh token 存储:', redisErr.message)
            return [
                null,
                {
                    accessToken,
                    refreshToken: null
                }
            ]
        }

        return [
            null,
            {
                accessToken,
                refreshToken
            }
        ]
    }

    // 管理员刷新 token
    static async adminRefresh(refreshToken) {
        if (!refreshToken) {
            const err = new global.errs.Forbidden('缺少 refresh token')
            return [err, null]
        }

        const refreshKey = `refresh_token:admin:${refreshToken}`

        try {
            const redis = getRedis()
            const data = await redis.get(refreshKey)
            if (!data) {
                const err = new global.errs.Forbidden('refresh token 无效或已过期')
                return [err, null]
            }

            const { admin_id } = JSON.parse(data)

            // 删除旧 refresh token（rotation）
            await redis.del(refreshKey)

            // 生成新的 access token 和 refresh token
            const accessToken = generateToken(admin_id, Auth.ADMIN)
            const newRefreshToken = generateRefreshToken()
            const newRefreshKey = `refresh_token:admin:${newRefreshToken}`
            const ttl = parseExpiresIn(process.env.REFRESH_EXPIRES_IN || '7d')
            await redis.setex(newRefreshKey, ttl, JSON.stringify({ admin_id }))

            return [
                null,
                {
                    accessToken,
                    refreshToken: newRefreshToken
                }
            ]
        } catch (redisErr) {
            console.warn('[Refresh] Redis 不可用:', redisErr.message)
            const err = new global.errs.Forbidden('服务暂不可用，请重新登录')
            return [err, null]
        }
    }

    // 管理员登出
    static async adminLogout(refreshToken) {
        if (!refreshToken) {
            return [null, null]
        }

        const refreshKey = `refresh_token:admin:${refreshToken}`

        try {
            const redis = getRedis()
            await redis.del(refreshKey)
        } catch (redisErr) {
            console.warn('[Logout] Redis 不可用:', redisErr.message)
        }

        return [null, null]
    }

    // 用户登录
    static async userLogin(params) {
        const { email, password } = params
        // 验证账号密码是否正确
        const [err, user] = await UserDao.verify(email, password)
        if (!err) {
            return [null, generateToken(user.id, Auth.USER), user.id]
        } else {
            return [err, null]
        }
    }
}

module.exports = {
    LoginManager
}
