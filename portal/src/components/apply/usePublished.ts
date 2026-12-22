import { useEffect, useState } from "preact/hooks";
import { fetchPublishedApplications, type PublicApplication } from "../../lib/public";

/** All published applications; null while they load */
export function usePublished() {
  const [apps, setApps] = useState<PublicApplication[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fetchPublishedApplications().then(setApps).catch(() => setFailed(true));
  }, []);
  return { apps, failed };
}
