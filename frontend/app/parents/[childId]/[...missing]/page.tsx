import { notFound } from "next/navigation";

// Catches wrong URLs such as /parents/<childId>/xyz. Without it they would get
// Next.js's plain 404 page, which has no sidebar and no way to log out.
export default function MissingPage() {
  notFound();
}
