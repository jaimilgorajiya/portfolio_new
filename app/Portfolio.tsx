"use client";
import { useEffect, useRef, useState } from "react";
import Chat from "./Chat";
import Image from "next/image";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { profile as p, projects } from "./data";

const sections = ["Home", "About", "Work", "Skills", "Experience", "Education", "Contact"];
function links(items: Record<string, string>) {
  return Object.entries(items).map(
    ([label, url]) =>
      url && (
        <a key={label} href={url}>
          {label} ↗
        </a>
      ),
  );
}
export default function Portfolio({ chatEnabled }: { chatEnabled: boolean }) {
  const menu = useRef<HTMLDialogElement>(null);
  const detail = useRef<HTMLDialogElement>(null);
  const [index, select] = useState(0);
  const [copied, setCopied] = useState(false);
  const project = projects[index];
  const study = project.caseStudy;
  const nav = sections.map((s, i) => (
    <a key={s} href={"#" + s} onClick={() => menu.current?.close()}>
      <small>0{i}</small> {s}
    </a>
  ));
  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const lenis = new Lenis({ autoRaf: true, anchors: true });
      lenis.on("scroll", ScrollTrigger.update);
      gsap.from("h1 span", {
        yPercent: 100,
        opacity: 0,
        duration: 0.85,
        stagger: 0.055,
        ease: "power4.out",
      });
      gsap
        .timeline({
          scrollTrigger: {
            trigger: "#Home",
            start: "top top",
            end: "bottom bottom",
            scrub: true,
            invalidateOnRefresh: true,
          },
        })
        .to("h1", { xPercent: -120 }, 0)
        .to(".surname", {
          xPercent: 100,
          x: () => window.innerWidth * 0.04,
          duration: 0.5,
          ease: "power1.inOut",
        }, 0)
        .addLabel("surnameExit")
        .to(".extra", { opacity: 0, duration: 0.2 }, 0)
        .to(
          ".photo",
          {
            width: "100%",
            height: "100%",
            left: "0%",
            top: "0%",
            duration: 0.5,
          },
          0,
        )
        .to(".photo img", { opacity: 0.28, duration: 0.3 }, "surnameExit-=0.2")
        .fromTo(
          ".intro",
          { autoAlpha: 0, y: 36 },
          { autoAlpha: 1, y: 0, duration: 0.3 },
          "surnameExit",
        )
        .to(".intro", { duration: 0.25, y: 0 });
      gsap.utils
        .toArray<HTMLElement>(".skill")
        .forEach((el, i) =>
          gsap.from(el, {
            xPercent: i % 2 ? -22 : 22,
            scrollTrigger: {
              trigger: el,
              start: "top bottom",
              end: "center center",
              scrub: true,
            },
          }),
        );
      gsap.utils.toArray<HTMLElement>(".history").forEach((history) => {
        gsap.from(history.querySelector(".line"), {
          scaleY: 0,
          transformOrigin: "top",
          scrollTrigger: {
            trigger: history,
            start: "top 80%",
            end: "bottom 75%",
            scrub: true,
          },
        });
      });
      gsap.from(".map", {
        scale: 1.06,
        opacity: 0,
        scrollTrigger: {
          trigger: ".overview",
          start: "top bottom",
          end: "clamp(top 65%)",
          scrub: true,
        },
      });
      return () => lenis.destroy();
    });
    mm.add(
      "(min-width: 800px) and (min-height: 560px) and (prefers-reduced-motion: no-preference)",
      () => {
        const track = document.querySelector<HTMLElement>(".track")!;
        track.classList.add("horizontal");
        const distance = () => track.scrollWidth - track.clientWidth;
        const progress = document.querySelector<HTMLElement>(".work-progress")!;
        const tween = gsap.to(track, {
          x: () => -distance(),
          ease: "none",
          scrollTrigger: {
            trigger: "#Work",
            start: "top top",
            refreshPriority: 1,
            onUpdate: ({ progress: fraction }) => {
              const filled = (1 + fraction * (projects.length - 1)) / projects.length;
              progress.style.transform = `scaleX(${filled})`;
            },
            pin: true,
            scrub: true,
            snap: {
              snapTo: 1 / (projects.length - 1),
              directional: true,
              inertia: false,
              delay: 0.15,
              duration: { min: 0.2, max: 0.5 },
              ease: "power2.out",
            },
            end: () => "+=" + distance(),
            invalidateOnRefresh: true,
          },
        });
        const focus = (e: FocusEvent) => {
          const t = tween.scrollTrigger!;
          const card = (e.target as HTMLElement).closest("article");
          if (card && Math.abs(card.getBoundingClientRect().left) > 1 && (e.target as HTMLElement).matches(":focus-visible"))
            window.scrollTo(0, t.start + card.offsetLeft);
        };
        track.addEventListener("focusin", focus);
        return () => {
          track.removeEventListener("focusin", focus);
          track.classList.remove("horizontal");
          progress.style.removeProperty("transform");
        };
      },
    );
    document.fonts.ready.then(() => ScrollTrigger.refresh());
    return () => mm.revert();
  }, []);
  return (
    <>
      <header>
        <a href="#Home" className="logo" aria-label="Jaimil Gorajiya home">
          <b>J</b><span>.</span>
        </a>
        <div className="header-actions">
          <a href={p.resume} target="_blank" rel="noopener"><small>Resume ↗</small></a>
          <button onClick={() => menu.current?.showModal()}>Menu ＋</button>
        </div>
      </header>
      {chatEnabled && <Chat />}
      <dialog ref={menu} data-lenis-prevent>
        <button onClick={() => menu.current?.close()}>Close ×</button>
        <nav>{nav}</nav>
      </dialog>
      <main>
        <section id="Home">
          <div className="cover">
            <div className="hero-content">
              <div className="photo">
                <Image src="/jaimil-window.png" alt="" fill priority sizes="100vw" />
              </div>
              <h1 aria-label={`${p.name} ${p.surname}`}>
                {[...p.name].map((c, i) => (
                  <span key={i}>{c}</span>
                ))}
              </h1>
              <div className="surname" aria-hidden>{p.surname}</div>
              <div className="extra">
                <svg className="portrait-code" viewBox="0 0 120 80" aria-hidden="true">
                  <path d="M35 16 10 40 35 64 M70 5 50 75 M85 16 110 40 85 64" fill="none" stroke="currentColor" strokeWidth="12" />
                </svg>
                <div className="place">
                  <strong>{p.role}</strong>
                  <small>Based in {p.location}</small>
                </div>
                <a className="scroll" href="#About">
                  ↓ &nbsp; Scroll to explore
                </a>
              </div>
            </div>
            <section className="intro" aria-labelledby="about-title">
              <small>01 / Jaimil Gorajiya</small>
              <h2 id="about-title">About me.</h2>
              <p>{p.bio}</p>
            </section>
          </div>
          <div id="About" aria-hidden="true" />
        </section>
        <section id="Work">
          <div className="track">
            {projects.map((q, i) => (
              <article key={q.name}>
                <span className="card-progress" aria-hidden style={{ transform: `scaleX(${(i + 1) / projects.length})` }} />
                <div className="project-copy">
                  <small className="project-count">
                    <span>02 / Selected work</span>
                    <span aria-hidden> — </span>
                    <span>0{i + 1} of 0{projects.length}</span>
                  </small>
                  <h2>{q.name}</h2>
                  <small>{q.type}</small>
                  <p>{q.brief}</p>
                  <button
                    onClick={() => {
                      select(i);
                      detail.current?.showModal();
                      detail.current?.scrollTo(0, 0);
                    }}
                  >
                    View project ↗
                  </button>
                </div>
                <div className={"art art" + i} aria-hidden>
                  <b>{q.art}</b><small>{q.caption}</small>
                </div>
              </article>
            ))}
          </div>
          <span className="work-progress" aria-hidden style={{ transform: `scaleX(${1 / projects.length})` }} />
        </section>
        <dialog ref={detail} data-lenis-prevent aria-labelledby="project-title" className="case-study">
          <button onClick={() => detail.current?.close()}>Close ×</button>
          <h2 id="project-title">{project.name}</h2>
          <small>{project.stack}</small>
          <h3>01 / The problem</h3>
          <p>{study.problem}</p>
          <h3>02 / The solution</h3>
          <p>{study.solution}</p>
          <h3>03 / Core features</h3>
          <dl className="features">
            {study.features.map(([title, description]) => (
              <div key={title}>
                <dt>{title}</dt>
                <dd>{description}</dd>
              </div>
            ))}
          </dl>
          {links({ Live: project.live, GitHub: project.code })}
        </dialog>
        <section id="Skills">
          <small>03 / Skills</small>
          {p.skills.map((s) => (
            <div key={s} className="skill">
              {s}
            </div>
          ))}
          <div className="skill-pattern" aria-hidden="true">
            {Array.from({ length: 56 * 7 }, (_, i) => {
              const column = Math.floor(i / 7);
              const row = i % 7;
              const center = 3 + 1.9 * Math.sin(column / 4.5);
              const noise = ((column * 37 + row * 17 + column * row * 3) % 29) / 29;
              const intensity = Math.round(4 - Math.abs(row - center) * 1.5 - noise * 3);
              return <i key={i} data-tone={Math.max(0, intensity)} />;
            })}
          </div>
        </section>
        {[
          { title: "Experience", entries: p.experience },
          { title: "Education", entries: p.education },
        ].map(({ title, entries }) => (
          <section key={title} id={title} className="timeline">
            <small>0{sections.indexOf(title)} / {title}</small>
            <div className="history">
              <div className="line" />
              {entries.map(([year, name, body]) => (
                <div key={year}>
                  <small>{year}</small>
                  <h2>{name}</h2>
                  {title === "Experience" && <h3>{p.role}</h3>}
                  <p>{body}</p>
                </div>
              ))}
            </div>
          </section>
        ))}
        <section id="Contact">
          <small>06 / Contact</small>
          <h2>
            Let’s build
            <br />
            together<span>.</span>
          </h2>
          {p.email && (
            <>
              <a href={"mailto:" + p.email}>{p.email}</a>{" "}
              <button
                onClick={async () => {
                  await navigator.clipboard.writeText(p.email);
                  setCopied(true);
                }}
              >
                {copied ? "Copied" : "Copy email"}
              </button>
            </>
          )}
          <div className="social-links">
            {links({ GitHub: p.github, LinkedIn: p.linkedin, Resume: p.resume })}
          </div>
        </section>
        <section className="overview">
          <small>Portfolio index / Select a section</small>
          <nav className="map">{nav}</nav>
          <footer>
            <small>© 2026 {p.name} {p.surname}</small>
            <a href="#Home"><small>Back to top ↑</small></a>
          </footer>
        </section>
      </main>
    </>
  );
}
