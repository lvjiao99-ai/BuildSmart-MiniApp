<script>
export default {
  onLaunch: function () {
    console.log('App Launch')

    // 登录拦截：本地无用户信息则跳转登录页
    const userInfo = uni.getStorageSync('userInfo')
    if (!userInfo || !userInfo.id) {
      // 获取当前页面栈，避免在登录页重复跳转
      const pages = getCurrentPages()
      const curPage = pages.length ? pages[pages.length - 1] : null
      const curRoute = curPage ? curPage.route : ''
      if (curRoute !== 'pages/login/index') {
        uni.reLaunch({ url: '/pages/login/index' })
      }
    }
  },
  onShow: function () {
    console.log('App Show')
  },
  onHide: function () {
    console.log('App Hide')
  },
}
</script>

<style>
/*每个页面公共css */
</style>
