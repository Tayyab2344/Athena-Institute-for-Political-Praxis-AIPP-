import { getCanonicalUrl } from "./siteUrl";

export interface BreadcrumbItem {
  name: string;
  item: string;
}

export function buildOrganizationSchema({ sameAs = [] }: { sameAs?: string[] } = {}) {
  const url = getCanonicalUrl("/");
  const logoUrl = getCanonicalUrl("/logo.png");

  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${url}#organization`,
    name: "Athena Institute for Political Praxis",
    alternateName: "AIPP",
    url,
    logo: {
      "@type": "ImageObject",
      "@id": `${url}#logo`,
      url: logoUrl,
      caption: "Athena Institute for Political Praxis"
    },
    image: getCanonicalUrl("/ideas-strategy.jpg"),
    description: "A non-partisan institutional policy institute advancing women leaders across multilateral statecraft, empirical foreign policy research, and diplomatic crisis simulation.",
    founder: {
      "@type": "Person",
      name: "Tayyaba Atiq",
      jobTitle: "Founder",
      url: getCanonicalUrl("/about#who-we-are")
    },
    ...(sameAs && sameAs.length > 0 ? { sameAs } : {}),
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "External Affairs & Inquiry Management",
      url: getCanonicalUrl("/contact")
    }
  };
}

export function buildWebSiteSchema() {
  const url = getCanonicalUrl("/");

  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${url}#website`,
    url,
    name: "Athena Institute for Political Praxis",
    description: "Official institutional website of the Athena Institute for Political Praxis (AIPP).",
    publisher: {
      "@id": `${url}#organization`
    },
    inLanguage: "en-US"
  };
}

export function buildWebPageSchema({
  title,
  description,
  path,
  pageType = "WebPage"
}: {
  title: string;
  description: string;
  path: string;
  pageType?: "WebPage" | "AboutPage" | "ContactPage";
}) {
  const pageUrl = getCanonicalUrl(path);
  const homeUrl = getCanonicalUrl("/");

  return {
    "@context": "https://schema.org",
    "@type": pageType,
    "@id": `${pageUrl}#webpage`,
    url: pageUrl,
    name: title,
    description,
    isPartOf: {
      "@id": `${homeUrl}#website`
    },
    about: {
      "@id": `${homeUrl}#organization`
    },
    inLanguage: "en-US"
  };
}

export function buildBreadcrumbSchema(items: BreadcrumbItem[]) {
  const homeUrl = getCanonicalUrl("/");

  const fullItems = [
    { name: "Home", item: homeUrl },
    ...items.map((it) => ({
      name: it.name,
      item: it.item.startsWith("http://") || it.item.startsWith("https://")
        ? it.item
        : getCanonicalUrl(it.item)
    }))
  ];

  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: fullItems.map((entry, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: entry.name,
      item: entry.item
    }))
  };
}

export function buildArticleSchema({
  title,
  description,
  path,
  imageUrl,
  publishedAt,
  modifiedAt,
  authorName,
  authorTitle,
  articleType = "Article"
}: {
  title: string;
  description: string;
  path: string;
  imageUrl?: string | null;
  publishedAt?: string | null;
  modifiedAt?: string | null;
  authorName?: string | null;
  authorTitle?: string | null;
  articleType?: "Article" | "BlogPosting";
}) {
  const articleUrl = getCanonicalUrl(path);
  const homeUrl = getCanonicalUrl("/");
  const fullImage = imageUrl
    ? (imageUrl.startsWith("http") ? imageUrl : getCanonicalUrl(imageUrl))
    : getCanonicalUrl("/ideas-strategy.jpg");

  return {
    "@context": "https://schema.org",
    "@type": articleType,
    "@id": `${articleUrl}#article`,
    isPartOf: {
      "@id": `${homeUrl}#website`
    },
    headline: title,
    description,
    mainEntityOfPage: articleUrl,
    url: articleUrl,
    image: fullImage,
    datePublished: publishedAt || undefined,
    dateModified: modifiedAt || publishedAt || undefined,
    author: authorName
      ? {
          "@type": "Person",
          name: authorName,
          jobTitle: authorTitle || undefined
        }
      : {
          "@id": `${homeUrl}#organization`
        },
    publisher: {
      "@id": `${homeUrl}#organization`
    },
    inLanguage: "en-US"
  };
}

export function buildProgramSchema({
  title,
  description,
  path,
  category,
  imageUrl
}: {
  title: string;
  description: string;
  path: string;
  category?: string;
  imageUrl?: string | null;
}) {
  const programUrl = getCanonicalUrl(path);
  const homeUrl = getCanonicalUrl("/");
  const fullImage = imageUrl
    ? (imageUrl.startsWith("http") ? imageUrl : getCanonicalUrl(imageUrl))
    : getCanonicalUrl("/ideas-strategy.jpg");

  return {
    "@context": "https://schema.org",
    "@type": "EducationalOccupationalProgram",
    "@id": `${programUrl}#program`,
    name: title,
    description,
    url: programUrl,
    image: fullImage,
    programType: category || "Diplomatic Statecraft & Strategic Leadership",
    provider: {
      "@id": `${homeUrl}#organization`
    }
  };
}

export function buildEventSchema({
  title,
  description,
  path,
  startDateTime,
  endDateTime,
  format,
  locationName,
  locationAddress,
  status,
  imageUrl
}: {
  title: string;
  description: string;
  path: string;
  startDateTime: string;
  endDateTime?: string | null;
  format: "IN_PERSON" | "VIRTUAL" | "HYBRID";
  locationName?: string | null;
  locationAddress?: string | null;
  status: "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  imageUrl?: string | null;
}) {
  const eventUrl = getCanonicalUrl(path);
  const homeUrl = getCanonicalUrl("/");
  const fullImage = imageUrl
    ? (imageUrl.startsWith("http") ? imageUrl : getCanonicalUrl(imageUrl))
    : getCanonicalUrl("/ideas-strategy.jpg");

  let attendanceMode = "https://schema.org/OfflineEventAttendanceMode";
  if (format === "VIRTUAL") {
    attendanceMode = "https://schema.org/OnlineEventAttendanceMode";
  } else if (format === "HYBRID") {
    attendanceMode = "https://schema.org/MixedEventAttendanceMode";
  }

  let eventStatus = "https://schema.org/EventScheduled";
  if (status === "CANCELLED") {
    eventStatus = "https://schema.org/EventCancelled";
  } else if (status === "COMPLETED") {
    eventStatus = "https://schema.org/EventPostponed";
  }

  return {
    "@context": "https://schema.org",
    "@type": "Event",
    "@id": `${eventUrl}#event`,
    name: title,
    description,
    url: eventUrl,
    image: fullImage,
    startDate: startDateTime,
    endDate: endDateTime || undefined,
    eventAttendanceMode: attendanceMode,
    eventStatus,
    location: format === "VIRTUAL"
      ? {
          "@type": "VirtualLocation",
          url: eventUrl
        }
      : {
          "@type": "Place",
          name: locationName || "Athena Institute for Political Praxis",
          address: locationAddress || "Islamabad, Pakistan"
        },
    organizer: {
      "@id": `${homeUrl}#organization`
    }
  };
}

