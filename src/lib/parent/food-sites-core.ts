import { z } from "zod";
import { readBoundedBody } from "./http";
import { SHARE_FOOD_ACCESS_SOURCE, shareName, shareAddress, type FoodAccessCityObservation } from "./food-access";

export const FOOD_SOURCE_URL = "https://www.phila.gov/food/";
export const FOOD_DIRECTORY_CACHE_SECONDS = 300;
const endpoint =
  "https://services.arcgis.com/fLeGjb7u4uXqeF9q/arcgis/rest/services/free_meal_sites/FeatureServer/0/query";
const days = ["mon", "tues", "wed", "thurs", "fri", "sat", "sun"] as const;
const optionalText = z.string().trim().max(500).nullish();
const sourceSite = z.object({
  objectid: z.number().int().positive(),
  site_name: z.string().trim().min(1).max(200),
  address: z.string().trim().min(1).max(300),
  zip_code: z.string().regex(/^191\d{2}$/),
  status: z.string().max(50),
  temporary_closure: optionalText,
  seasonally_closed: optionalText,
  category_type: optionalText,
  website: optionalText,
  phone_number: optionalText,
  zip_code_exceptions: optionalText,
});
function closed(site: z.infer<typeof sourceSite>) {
  return site.status !== "Active" ||
    (site.temporary_closure && site.temporary_closure.toLowerCase() !== "no") ||
    (site.seasonally_closed && site.seasonally_closed.toLowerCase() !== "no");
}
export type FoodSite = {
  id: number;
  name: string;
  address: string;
  zip: string;
  category: string | null;
  phoneNumber: string | null;
  website: string | null;
  hours: {
    day: (typeof days)[number];
    windows: string[];
    notes: string | null;
  }[];
  serviceAreaNotes: string | null;
};
export type FoodSiteResult = {
  sites: FoodSite[];
  sourceUrl: string;
  checkedAt: string;
  availability: "city_listed_unconfirmed";
  moreSitesAvailable: boolean;
  sourceObservations?: { id: number; state: "closed" | "delivery_only" | "identity_conflict" | "conflicting_hours" }[];
};

/** Public ZIP-level discovery only: no account, family information or application is sent. */
async function readDirectory(zip: string, fetcher: typeof fetch, checkShare = false) {
  z.string()
    .regex(/^191\d{2}$/)
    .parse(zip);
  const hoursFields = days.flatMap((day) =>
    ["start1", "end1", "start2", "end2", "exceptions"].map(
      (field) => `hours_${day}_${field}`,
    ),
  );
  const url = new URL(endpoint);
  url.search = new URLSearchParams({
    // Include non-active rows and moves. The historical ID is only a conflict signal.
    where: checkShare
      ? "zip_code='19129' OR objectid=122 OR UPPER(site_name) LIKE 'SHARE%FRIDGE%' OR UPPER(address) LIKE '2901%HUNTING PARK%'"
      : `zip_code='${zip}' AND status='Active'`,
    outFields: [
      "objectid",
      "site_name",
      "address",
      "zip_code",
      "status",
      "temporary_closure",
      "seasonally_closed",
      "category_type",
      "website",
      "phone_number",
      "zip_code_exceptions",
      ...hoursFields,
    ].join(","),
    orderByFields: "site_name,objectid",
    resultRecordCount: "50",
    returnGeometry: "false",
    f: "json",
  }).toString();
  const response = await fetcher(url, {
    signal: AbortSignal.timeout(10000),
    redirect: "error",
    // Do not give old results a new checkedAt time during background revalidation.
    cache: "no-store",
  });
  if (!response.ok) throw new Error("food_directory_unavailable");
  return z
    .object({
      features: z
        .array(z.object({ attributes: z.record(z.string(), z.unknown()) }))
        .max(50),
      exceededTransferLimit: z.boolean().optional(),
    })
    .parse(
      JSON.parse(
        new TextDecoder().decode(await readBoundedBody(response, 512000)),
      ),
    );
}

export async function findFoodSites(zip: string, fetcher: typeof fetch = fetch): Promise<FoodSiteResult> {
  const data = await readDirectory(zip, fetcher);
  const sites: FoodSite[] = [];
  const sourceObservations: NonNullable<FoodSiteResult["sourceObservations"]> = [];
  for (const { attributes } of data.features) {
    const parsed = sourceSite.safeParse(attributes);
    if (!parsed.success || parsed.data.zip_code !== zip) continue;
    const site = parsed.data;
    if (closed(site)) {
      sourceObservations.push({ id: site.objectid, state: "closed" });
      continue;
    }
    const deliveryOnly = /delivery[\s-]*only/i.test(site.category_type ?? "");
    if (deliveryOnly)
      sourceObservations.push({ id: site.objectid, state: "delivery_only" });
    const hours = days.flatMap((day) => {
      const windows: string[] = [];
      for (const index of [1, 2]) {
        const start = optionalText.safeParse(
          attributes[`hours_${day}_start${index}`],
        );
        const end = optionalText.safeParse(
          attributes[`hours_${day}_end${index}`],
        );
        if (start.success && end.success && start.data && end.data)
          windows.push(`${start.data}–${end.data}`);
      }
      const notes = optionalText.safeParse(
        attributes[`hours_${day}_exceptions`],
      );
      if (!windows.length && (!notes.success || !notes.data)) return [];
      return [
        { day, windows, notes: notes.success ? notes.data || null : null },
      ];
    });
    let website: string | null = null;
    if (site.website) {
      try {
        const link = new URL(site.website);
        if (link.protocol === "https:" && !link.username && !link.password)
          website = link.href;
      } catch {
        // Malformed source links are omitted; the City finder remains available.
      }
    }
    sites.push({
      id: site.objectid,
      name: site.site_name,
      address: site.address,
      zip: site.zip_code,
      category: site.category_type || null,
      phoneNumber:
        site.phone_number && /^[+\d(). -]{7,30}$/.test(site.phone_number)
          ? site.phone_number
          : null,
      website,
      hours,
      serviceAreaNotes: site.zip_code_exceptions || null,
    });
  }
  return {
    sites,
    sourceUrl: FOOD_SOURCE_URL,
    checkedAt: new Date().toISOString(),
    availability: "city_listed_unconfirmed",
    moreSitesAvailable: data.exceededTransferLimit === true,
    sourceObservations,
  };
}

/** A recycled City ID is neither proof of access nor proof that the fridge closed. */
export async function findShareFoodAccessObservation(fetcher: typeof fetch = fetch): Promise<FoodAccessCityObservation> {
  try {
    const data = await readDirectory("19129", fetcher, true);
    const checkedAt = new Date().toISOString();
    const rows = data.features.map(row => row.attributes);
    const candidates = rows.filter(row =>
      shareName(String(row.site_name)) || shareAddress(String(row.address)));
    const oldId = SHARE_FOOD_ACCESS_SOURCE.cityRecordId;
    const historical = rows.some(row => String(row.objectid) === String(oldId));
    if (data.exceededTransferLimit || candidates.length > 1)
      return { recordId: null, checkedAt, state: "identity_conflict" };
    if (!candidates.length)
      return historical ? { recordId: oldId, checkedAt, state: "identity_conflict" }
        : { recordId: null, checkedAt, state: "not_returned" };
    const row = candidates[0], site = sourceSite.safeParse(row).data;
    if (!site || site.zip_code !== "19129" || !shareName(site.site_name) || !shareAddress(site.address) ||
        rows.some(other => other !== row && String(other.objectid) === String(site.objectid)))
      return row.objectid === oldId ? { recordId: oldId, checkedAt, state: "identity_conflict" }
        : { recordId: null, checkedAt, state: "identity_conflict" };
    const evidence = { recordId: site.objectid, checkedAt, name: site.site_name, address: site.address, zip: "19129" as const };
    if (closed(site)) return { ...evidence, state: "closed" };
    if (/delivery[\s-]*only/i.test([site.category_type, site.zip_code_exceptions].join(" ")))
      return { ...evidence, state: "delivery_only" };
    if (!/^(?:food site|community fridge)$/i.test(site.category_type ?? "") ||
        /\bno pick[\s-]*up\b/i.test(site.zip_code_exceptions ?? ""))
      return { ...evidence, state: "identity_conflict" };
    for (const day of days) {
      const times = ["start1","end1","start2","end2"].map(field => row["hours_" + day + "_" + field]);
      const note = optionalText.safeParse(row["hours_" + day + "_exceptions"]);
      if (times.some(value => value != null && (typeof value !== "string" || value.trim() !== "")) ||
          !note.success || (note.data && !/^(?:open\s+)?(?:24\s+hours|24\s*\/\s*7)[.!]?$/i.test(note.data)))
        return { ...evidence, state: "conflicting_hours" };
    }
    return { ...evidence, state: "listed_unconfirmed" };
  } catch {
    return { recordId: null, checkedAt: new Date().toISOString(), state: "unavailable" };
  }
}
