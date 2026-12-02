import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.pexels.com",
      },
    ],
  },
  // The per-post OG image route reads content/blog/*.mdx via fs at request
  // time; computed paths aren't picked up by output file tracing, so include
  // them explicitly for every blog route (keys are picomatch route globs).
  outputFileTracingIncludes: {
    "/api/sign/**": ["./public/fonts/waivers/*.ttf"],
    "/blog/**": ["./content/blog/*.mdx"],
  },
  // Safety-net apex -> www redirect. Next anchors `has` host values (^...$),
  // so "flatwaiver.com" matches the apex only, never www — no redirect loop,
  // and preview *.vercel.app hosts are unaffected. The cleanest place to
  // enforce this is Vercel's domain settings (assign www as primary); this
  // guarantees it even if that's ever misconfigured.
  async redirects() {
    return [
      {
        source: "/index",
        destination: "https://www.flatwaiver.com/",
        permanent: true,
      },
      {
        source: "/:path*",
        has: [{ type: "host", value: "flatwaiver.com" }],
        destination: "https://www.flatwaiver.com/:path*",
        permanent: true,
      },
    ];
  },
  // The generated OG images (site-wide + per-post) are real routes Google can
  // discover and list as "pages". They're images, not content — mark them
  // noindex so Search Console stops flagging them.
  async headers() {
    return [
      ...(process.env.FLATWAIVER_ENV === "staging" ? [{
        source: "/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" }],
      }] : []),
      {
        source: "/opengraph-image",
        headers: [{ key: "X-Robots-Tag", value: "noindex" }],
      },
      {
        source: "/blog/:slug/opengraph-image",
        headers: [{ key: "X-Robots-Tag", value: "noindex" }],
      },
    ];
  },
};

export default nextConfig;
