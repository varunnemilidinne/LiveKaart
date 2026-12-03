/** @type {import('next').NextConfig} */
const nextConfig = {
  // Deployment id for release lines on the production health dashboard (set by Vercel at build time).
  env: { NEXT_PUBLIC_DEPLOY_ID: process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_URL || '' },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'images.openfoodfacts.org' },
      { protocol: 'https', hostname: 'static.openfoodfacts.org' },
      { protocol: 'https', hostname: '**.supabase.co' },
      { protocol: 'https', hostname: 'img.logo.dev' },
      { protocol: 'https', hostname: 'logo.clearbit.com' },
    ],
  },
}
module.exports = nextConfig
