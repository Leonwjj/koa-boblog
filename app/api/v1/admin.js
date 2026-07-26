/**
 * @description 管理员的路由 API 接口
 * @description Administrator's routing API interface
 * @author 梁凤波, Peter Liang
 */

const Router = require('koa-router')

const { RegisterValidator, AdminLoginValidator } = require('@validators/admin')

const { AdminDao } = require('@dao/admin')
const { Auth } = require('@middlewares/auth')
const { LoginManager } = require('@service/login')
const { Resolve } = require('@lib/helper')
const res = new Resolve()

const AUTH_ADMIN = 16

const router = new Router({
    prefix: '/api/v1/admin'
})

/**
 * Cookie 配置
 */
const REFRESH_COOKIE_KEY = 'refreshToken'
const getRefreshCookieOpts = () => {
    const maxAge = 7 * 24 * 60 * 60 * 1000 // 7天
    return {
        maxAge,
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/api/v1/admin'
    }
}

// 管理员注册
router.post('/register', async ctx => {
    // 通过验证器校验参数是否通过
    const v = await new RegisterValidator().validate(ctx)

    // 创建管理员
    const [err, data] = await AdminDao.create({
        email: v.get('body.email'),
        password: v.get('body.password2'),
        nickname: v.get('body.nickname')
    })

    if (!err) {
        // 返回结果
        ctx.response.status = 200
        ctx.body = res.json(data)
    } else {
        ctx.body = res.fail(err)
    }
})

// 管理员登录
router.post('/login', async ctx => {
    const v = await new AdminLoginValidator().validate(ctx)

    const [err, data] = await LoginManager.adminLogin({
        email: v.get('body.email'),
        password: v.get('body.password')
    })

    if (!err) {
        // 设置 refresh token 到 httpOnly cookie
        if (data.refreshToken) {
            ctx.cookies.set(REFRESH_COOKIE_KEY, data.refreshToken, getRefreshCookieOpts())
        }

        ctx.response.status = 200
        // access token 返回在 body 中，前端自己存储
        ctx.body = res.json({ accessToken: data.accessToken })
    } else {
        ctx.body = res.fail(err, err.msg)
    }
})

// 刷新 token
router.post('/refresh', async ctx => {
    const refreshToken = ctx.cookies.get(REFRESH_COOKIE_KEY)

    const [err, data] = await LoginManager.adminRefresh(refreshToken)

    if (!err) {
        // 更新 refresh token cookie（rotation）
        ctx.cookies.set(REFRESH_COOKIE_KEY, data.refreshToken, getRefreshCookieOpts())

        ctx.response.status = 200
        ctx.body = res.json({ accessToken: data.accessToken })
    } else {
        // 刷新失败，清除无效的 cookie
        ctx.cookies.set(REFRESH_COOKIE_KEY, '', { ...getRefreshCookieOpts(), maxAge: 0 })
        ctx.body = res.fail(err, err.msg)
    }
})

// 管理员登出
router.post('/logout', async ctx => {
    const refreshToken = ctx.cookies.get(REFRESH_COOKIE_KEY)

    // 删除 Redis 中的 refresh token
    await LoginManager.adminLogout(refreshToken)

    // 清除 cookie
    ctx.cookies.set(REFRESH_COOKIE_KEY, '', { ...getRefreshCookieOpts(), maxAge: 0 })

    ctx.response.status = 200
    ctx.body = res.success('已登出')
})

// 获取管理员信息
router.get('/auth', new Auth(AUTH_ADMIN).m, async ctx => {
    // 获取用户ID
    const id = ctx.auth.uid

    // 查询用户信息
    let [err, data] = await AdminDao.detail(id)

    if (!err) {
        // 返回结果
        ctx.response.status = 200
        ctx.body = res.json(data)
    } else {
        ctx.body = res.fail(err)
    }
})

module.exports = router
