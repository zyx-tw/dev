import { HomeScreen } from "@/components/home-screen"
import { pageMap } from "@/lib/map"
import { listStored } from "@/lib/pages"

export const dynamic = "force-dynamic"

export default async function Home() {
  return <HomeScreen map={pageMap(await listStored())} />
}
