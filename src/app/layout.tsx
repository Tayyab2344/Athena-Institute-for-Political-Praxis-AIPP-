import type { Metadata } from "next";
import { Playfair_Display, Plus_Jakarta_Sans, Cormorant_Garamond, Manrope } from "next/font/google";
import "./globals.css";
import PageTransition from "@/components/ui/PageTransition";
import InitialLoader from "@/components/ui/InitialLoader";
import PublicAssistantLoader from "@/components/ai/PublicAssistantLoader";
import JsonLd from "@/components/seo/JsonLd";
import { buildOrganizationSchema, buildWebSiteSchema } from "@/lib/seo/jsonLd";
import { getCanonicalUrl, getSiteUrl } from "@/lib/seo/siteUrl";

const playfair = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-serif",
  display: "swap",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const cormorant = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-hero-serif",
  display: "swap",
});

const manrope = Manrope({
  subsets: ["latin"],
  variable: "--font-hero-sans",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: {
    default: "Athena Institute for Political Praxis | Women Shaping Global Governance",
    template: "%s | Athena Institute for Political Praxis"
  },
  description: "A prestigious international policy institute connecting empirical research, diplomatic crisis simulation, and strategic advocacy to advance women in multilateral governance.",
  keywords: [
    "Women in Diplomacy",
    "International Relations Institute",
    "Political Praxis",
    "Geopolitical Research",
    "Crisis Simulation",
    "Public Advocacy",
    "Global Governance",
    "Multilateral Negotiations",
    "Diplomatic Statecraft"
  ],
  authors: [{ name: "Athena Institute for Political Praxis" }],
  alternates: {
    canonical: getCanonicalUrl("/")
  },
  openGraph: {
    title: "Athena Institute for Political Praxis | Women Shaping Global Governance",
    description: "Empirical policy research, diplomatic crisis simulation, and strategic public advocacy elevating women leaders in global statecraft.",
    url: getCanonicalUrl("/"),
    siteName: "Athena Institute for Political Praxis",
    images: [
      {
        url: getCanonicalUrl("/ideas-strategy.jpg"),
        width: 1200,
        height: 630,
        alt: "Athena Institute for Political Praxis Leadership Consultation"
      }
    ],
    locale: "en_US",
    type: "website"
  },
  twitter: {
    card: "summary_large_image",
    title: "Athena Institute for Political Praxis | Women Shaping Global Governance",
    description: "Elevating women leaders across international diplomacy, statecraft, and multilateral decision-making.",
    images: [getCanonicalUrl("/ideas-strategy.jpg")]
  },
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/logo.png", type: "image/png" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" }
    ],
    shortcut: "/favicon.ico",
    apple: [
      { url: "/logo.png" }
    ]
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1
    }
  }
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const organizationSchema = buildOrganizationSchema();
  const webSiteSchema = buildWebSiteSchema();

  const introBootScript =
    "(function(){try{var p=location.pathname||'';if(p.indexOf('/admin')===0)return;if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;if(sessionStorage.getItem('aipp_intro_seen')==='1')return;document.documentElement.classList.add('aipp-intro-boot');setTimeout(function(){document.documentElement.classList.remove('aipp-intro-boot');},4000);}catch(e){}})();";

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${playfair.variable} ${jakarta.variable} ${cormorant.variable} ${manrope.variable} scroll-smooth`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: introBootScript }} />
        <JsonLd schema={[organizationSchema, webSiteSchema]} />
      </head>
      <body className="bg-background text-foreground antialiased min-h-screen flex flex-col font-sans">
        <InitialLoader />
        <PageTransition>{children}</PageTransition>
        <PublicAssistantLoader />
      </body>
    </html>
  );
}
