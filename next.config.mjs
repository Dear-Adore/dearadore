/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Workers runtime melarang eval(); SDK Firestore versi Node (gRPC/protobufjs) memakai codegen eval.
  // Di bundle server pakai Firestore Lite (REST/fetch). Bundle browser tetap SDK penuh.
  webpack: (config, { isServer }) => {
    if (isServer) {
      config.resolve.alias = { ...(config.resolve.alias || {}), 'firebase/firestore$': 'firebase/firestore/lite' };
    }
    return config;
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
      {
        protocol: 'https',
        hostname: 'via.placeholder.com',
      },
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com',
      },
    ],
  },
  async redirects() {
    return [
      {
        source: '/profile',
        destination: '/',
        permanent: true,
      },
      {
        source: '/beranda',
        destination: '/',
        permanent: true,
      },
      {
        source: '/account',
        destination: '/akun',
        permanent: true,
      },
      {
        source: '/login',
        destination: '/akun',
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
