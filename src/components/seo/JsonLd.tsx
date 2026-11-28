interface JsonLdProps {
  schema: Record<string, unknown> | Array<Record<string, unknown>>;
}

export default function JsonLd({ schema }: JsonLdProps) {
  if (!schema) {
    return null;
  }

  const jsonString = JSON.stringify(schema).replace(/</g, "\\u003c");

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: jsonString }}
    />
  );
}

