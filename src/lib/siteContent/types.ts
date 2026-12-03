export interface AboutHeroContent {
  eyebrow?: string;
  headline?: string;
  body?: string;
  ctaText?: string;
  ctaUrl?: string;
  secondaryCtaText?: string;
  secondaryCtaUrl?: string;
  imageUrl?: string;
  imageAlt?: string;
  imageCaption?: string;
}

export interface WhoWeAreContent {
  eyebrow?: string;
  title?: string;
  narrative1?: string;
  narrative2?: string;
  founderName?: string;
  founderTitle?: string;
  founderBio?: string;
  imageUrl?: string;
  imageAlt?: string;
  imageCaption?: string;
}

export interface MissionVisionContent {
  eyebrow?: string;
  title?: string;
  missionNumber?: string;
  missionTitle?: string;
  missionBody?: string;
  visionNumber?: string;
  visionTitle?: string;
  visionBody?: string;
}

export interface ApproachPillar {
  number: string;
  phase: string;
  title: string;
  description: string;
  linkText: string;
  href: string;
}

export interface ApproachContent {
  eyebrow?: string;
  title?: string;
  subtitle?: string;
  pillars?: ApproachPillar[];
}

