// Apple VisionPro Ultra Interactive Controller

document.addEventListener('DOMContentLoaded', () => {
  const navbar = document.getElementById('navbar')
  const stage = document.getElementById('stage')
  const winCode = document.querySelector('.win-code')
  const winPlayer = document.querySelector('.win-player')
  const buyBtn = document.getElementById('buyBtn')

  // 1. Dynamic Glass Navbar on Scroll
  window.addEventListener('scroll', () => {
    if (window.scrollY > 30) {
      navbar.style.background = 'rgba(0, 0, 0, 0.88)'
      navbar.style.boxShadow = '0 10px 30px rgba(0, 0, 0, 0.4)'
    } else {
      navbar.style.background = 'rgba(0, 0, 0, 0.72)'
      navbar.style.boxShadow = 'none'
    }
  })

  // 2. Interactive Parallax Depth for Spatial Canvas
  if (stage && winCode && winPlayer) {
    stage.addEventListener('mousemove', (e) => {
      const rect = stage.getBoundingClientRect()
      const x = (e.clientX - rect.left) / rect.width - 0.5
      const y = (e.clientY - rect.top) / rect.height - 0.5

      // Layer 1 moves gently
      winCode.style.transform = `translate(${x * 35}px, ${y * 25}px) rotateY(${x * 8}deg) rotateX(${-y * 8}deg)`

      // Layer 2 moves with higher depth
      winPlayer.style.transform = `translate(${x * -50}px, ${y * -35}px) rotateY(${x * -12}deg) rotateX(${y * 12}deg)`
    })

    stage.addEventListener('mouseleave', () => {
      winCode.style.transform = 'translate(0, 0) rotateY(0) rotateX(0)'
      winPlayer.style.transform = 'translate(0, 0) rotateY(0) rotateX(0)'
    })
  }

  // 3. Apple-style Action Toast
  function showToast(message) {
    const existing = document.querySelector('.apple-toast')
    if (existing) existing.remove()

    const toast = document.createElement('div')
    toast.className = 'apple-toast'
    toast.innerHTML = `
      <div class="toast-content">
        <span class="toast-icon"></span>
        <span>${message}</span>
      </div>
    `
    document.body.appendChild(toast)

    // Add CSS for toast dynamically if needed
    toast.style.position = 'fixed'
    toast.style.bottom = '30px'
    toast.style.left = '50%'
    toast.style.transform = 'translateX(-50%) translateY(20px)'
    toast.style.background = 'rgba(28, 28, 30, 0.95)'
    toast.style.backdropFilter = 'blur(20px)'
    toast.style.border = '1px solid rgba(255, 255, 255, 0.2)'
    toast.style.padding = '12px 24px'
    toast.style.borderRadius = '980px'
    toast.style.color = '#f5f5f7'
    toast.style.fontSize = '14px'
    toast.style.fontWeight = '500'
    toast.style.zIndex = '9999'
    toast.style.opacity = '0'
    toast.style.transition = 'all 0.35s cubic-bezier(0.16, 1, 0.3, 1)'
    toast.style.boxShadow = '0 12px 35px rgba(0, 0, 0, 0.5)'

    requestAnimationFrame(() => {
      toast.style.opacity = '1'
      toast.style.transform = 'translateX(-50%) translateY(0)'
    })

    setTimeout(() => {
      toast.style.opacity = '0'
      toast.style.transform = 'translateX(-50%) translateY(15px)'
      setTimeout(() => toast.remove(), 400)
    }, 3000)
  }

  if (buyBtn) {
    buyBtn.addEventListener('click', () => {
      showToast('VisionPro Ultra pre-orders open this Friday.')
    })
  }

  console.log(' Apple VisionPro Landing Page loaded successfully.')
})
