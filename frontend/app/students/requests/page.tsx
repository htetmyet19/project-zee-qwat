import { RequestsView } from "./RequestsView";
import { REQUEST_TYPES } from "../_lib/types";

export default async function RequestsPage({ searchParams }: PageProps<"/students/requests">) {
  const { type } = await searchParams;
  return <RequestsView initialType={REQUEST_TYPES.find((value) => value === type) ?? "leave"} />;
}
