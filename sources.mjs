export const groups = {
  "Job boards":
    "LinkedIn=linkedin.com/jobs Internshala=internshala.com Unstop=unstop.com Naukri=naukri.com Indeed=indeed.com Wellfound=wellfound.com Foundit=foundit.in Glassdoor=glassdoor.co.in Cutshort=cutshort.io Instahyre=instahyre.com Hirist=hirist.tech Freshersworld=freshersworld.com PlacementIndia=placementindia.com Apna=apna.co LetsIntern=letsintern.com",
  "Hiring systems":
    "Greenhouse=greenhouse.io Lever=lever.co Ashby=ashbyhq.com Workday=myworkdayjobs.com SmartRecruiters=smartrecruiters.com Workable=workable.com Jobvite=jobvite.com BambooHR=bamboohr.com iCIMS=icims.com Oracle=oraclecloud.com SuccessFactors=successfactors.com",
  Startups:
    "Y_Combinator=ycombinator.com/jobs Startup_India=startupindia.gov.in F6S=f6s.com Product_Hunt=producthunt.com Hacker_News=news.ycombinator.com VC_portfolios=jobs.accel.com",
  Remote:
    "Remote_OK=remoteok.com We_Work_Remotely=weworkremotely.com Himalayas=himalayas.app Remotive=remotive.com Working_Nomads=workingnomads.com Remote.co=remote.co Dynamite_Jobs=dynamitejobs.com Jobgether=jobgether.com",
  "Research & student":
    "AICTE=internship.aicte-india.org NCS=ncs.gov.in ISRO=isro.gov.in DRDO=drdo.gov.in IIT=iitm.ac.in NIT=nitt.edu IISc=iisc.ac.in IIIT=iiit.ac.in GSoC=summerofcode.withgoogle.com Outreachy=outreachy.org LFX=mentorship.lfx.linuxfoundation.org CERN=careers.cern DAAD=daad.de",
  Community:
    "GitHub=github.com Reddit=reddit.com Announcements=medium.com Engineering_blogs=dev.to Newsletters=substack.com Campus=vit.ac.in",
};
export const sites = Object.entries(groups).flatMap(([group, str]) =>
  str.split(" ").map((s) => {
    const [n, path] = s.split("=");
    return {
      group,
      name: n.replaceAll("_", " "),
      path,
      domain: path.split("/")[0],
    };
  }),
);
export function domain(url) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" ? u.hostname : "";
  } catch {
    return "";
  }
}
export const list = (s) =>
  String(s || "")
    .split(/[,\n]/)
    .map((x) => x.trim())
    .filter(Boolean);
export { rank } from "./matching.mjs";
export function merge(jobs) {
  const map = new Map();
  for (const j of jobs) {
    if (!domain(j.url) || !j.title) continue;
    const key =
      j.company && j.location
        ? [j.company, j.title, j.location]
            .join("|")
            .toLowerCase()
            .replace(/\s+/g, " ")
        : j.url.split("#")[0];
    const old = map.get(key);
    map.set(key, {
      ...(old?.board && !j.board ? old : j),
      links: [...new Set([...(old?.links || []), ...(j.links || []), j.url])],
    });
  }
  return [...map.values()];
}
