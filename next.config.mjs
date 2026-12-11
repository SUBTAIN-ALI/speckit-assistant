/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: 'standalone',
  // node-pty is a native addon and must not be bundled by webpack; load it from
  // node_modules at runtime on the server instead. officeparser runs pdf.js in a
  // child process from its own files, so it is loaded from node_modules too.
  serverExternalPackages: ['node-pty', 'officeparser', 'ws'],
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  experimental: {
    // The middleware (Host/Origin checks) runs on every route, and Next.js
    // truncates request bodies above this size when it does — meeting
    // recordings uploaded for transcription are often larger than the 10 MB default.
    middlewareClientMaxBodySize: '500mb',
  },
};

export default nextConfig;
