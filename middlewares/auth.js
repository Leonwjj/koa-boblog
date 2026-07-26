const basicAuth = require('basic-auth')
const jwt = require('jsonwebtoken')

class Auth {
    constructor(level) {
        this.level = level || 1

        Auth.USER = 8
        Auth.ADMIN = 16
        Auth.SPUSER_ADMIN = 32
    }

    get m() {
        // token 检测
        // 支持两种方式：
        // 1. HTTP Basic Auth（兼容旧版）
        // 2. Authorization: Bearer <token>
        return async (ctx, next) => {
            let token

            // 优先尝试 Authorization: Bearer <token>
            const authHeader = ctx.request.headers.authorization
            if (authHeader && authHeader.startsWith('Bearer ')) {
                token = authHeader.slice(7)
            } else {
                // 回退到 Basic Auth
                const tokenToken = basicAuth(ctx.req)
                if (!tokenToken || !tokenToken.name) {
                    const errMsg = '需要携带token值'
                    throw new global.errs.Forbidden(errMsg)
                }
                token = tokenToken.name
            }

            if (!token) {
                const errMsg = '需要携带token值'
                throw new global.errs.Forbidden(errMsg)
            }

            let errMsg = '无效的token'

            try {
                var decode = jwt.verify(token, process.env.SECRET_KEY)
            } catch (error) {
                // token 不合法 过期
                if (error.name === 'TokenExpiredError') {
                    errMsg = 'token已过期'
                }

                throw new global.errs.Forbidden(errMsg)
            }

            if (decode.scope < this.level) {
                errMsg = '权限不足'
                throw new global.errs.Forbidden(errMsg)
            }

            ctx.auth = {
                uid: decode.uid,
                scope: decode.scope
            }

            await next()
        }
    }
}

module.exports = {
    Auth
}
