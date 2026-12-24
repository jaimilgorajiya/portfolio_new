import { chat } from "./api/chat/config";
import type { Metadata } from "next";
import Portfolio from "./Portfolio";
import { profile } from "./data";
import { siteUrl } from "./site";

const name = `${profile.name} ${profile.surname}`;
const title = `${name} — Full-Stack Developer`;
const description = "Explore Jaimil Gorajiya’s web and mobile projects, from HR and payroll software to developer tools built with React, React Native and Node.js.";

export async function generateMetadata(): Promise<Metadata> {
  const url = await siteUrl();
  const image = {
    url: new URL("/social-preview.jpg", url),
    width: 1200,
    height: 630,
    alt: `${name}, full-stack developer`,
  };
  return {
    title,
    description,
    authors: [{ name }],
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      siteName: name,
      title,
      description,
      url,
      images: [image],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export default function Page() {
  const person = {
    "@context": "https://schema.org",
    "@type": "Person",
    name,
    jobTitle: profile.role,
    sameAs: [profile.github, profile.linkedin],
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{
        __html: JSON.stringify(person).replace(/</g, "\\u003c"),
      }} />
      <Portfolio chatEnabled={Boolean(chat.base && chat.model)} />
    </>
  );
}
