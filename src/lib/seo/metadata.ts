import type { Metadata } from "next";
import { getCanonicalUrl, getSiteUrl } from "./siteUrl";

export interface ConstructMetadataParams {
  title?: string;
  description?: string;
  path?: string;
  ogImage?: string;
  ogImageAlt?: string;
  type?: "website" | "article";
  publishedTime?: string | null;
  modifiedTime?: string | null;
  authors?: string[];
  tags?: string[];
  noIndex?: boolean;
}

const DEFAULT_TITLE = "Athena Institute for Political Praxis | Women Shaping Global Governance";
const DEFAULT_DESCRIPTION = "The Athena Institute for Political Praxis (AIPP) connects empirical policy research, strategic diplomatic simulation, and public advocacy to elevate women leaders in multilateral governance.";
const DEFAULT_OG_IMAGE = "/ideas-strategy.jpg";
const DEFAULT_OG_ALT = "AIPP Diplomatic Leaders in Strategic Consultation";

export function constructMetadata({
  title,
  description = DEFAULT_DESCRIPTION,
  path = "/",
  ogImage = DEFAULT_OG_IMAGE,
  ogImageAlt = DEFAULT_OG_ALT,
  type = "website",
  publishedTime,
  modifiedTime,
  authors,
  tags,
  noIndex = false
}: ConstructMetadataParams = {}): Metadata {
  const canonicalUrl = getCanonicalUrl(path);
  const siteUrl = getSiteUrl();

  const fullImageUrl = ogImage.startsWith("http://") || ogImage.startsWith("https://")
    ? ogImage
    : getCanonicalUrl(ogImage);

  const images = [
    {
      url: fullImageUrl,
      width: 1200,
      height: 630,
      alt: ogImageAlt
    }
  ];

  const metadata: Metadata = {
    metadataBase: new URL(siteUrl),
    title: title ? { default: title, template: "%s | Athena Institute for Political Praxis" } : DEFAULT_TITLE,
    description,
    alternates: {
      canonical: canonicalUrl
    },
    openGraph: {
      title: title || DEFAULT_TITLE,
      description,
      url: canonicalUrl,
      siteName: "Athena Institute for Political Praxis",
      locale: "en_US",
      type,
      images,
      ...(type === "article" && {
        publishedTime: publishedTime || undefined,
        modifiedTime: modifiedTime || undefined,
        authors: authors && authors.length > 0 ? authors : ["Athena Institute for Political Praxis"],
        tags: tags || undefined
      })
    },
    twitter: {
      card: "summary_large_image",
      title: title || DEFAULT_TITLE,
      description,
      images: [fullImageUrl]
    },
    robots: noIndex
      ? {
          index: false,
          follow: false,
          nocache: true,
          googleBot: {
            index: false,
            follow: false
          }
        }
      : {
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

  return metadata;
}

