import { Suspense } from "react";
import App, { Skeleton } from "./app";

export default function Page() {
  return <Suspense fallback={<Skeleton />}><App /></Suspense>;
}
