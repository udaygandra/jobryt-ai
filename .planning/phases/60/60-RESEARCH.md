# Phase 60 Research: Comparative Analysis of Tailored Resume Engine vs. Tailored Resume Generator Skill

## Executive Summary
This document provides a comprehensive side-by-side comparison between Jobryt AI's existing tailoring engine (`prompts/resume-tailoring.txt` & `scripts/engine/tailor-engine.js`) and the candidate "Tailored Resume Generator" skill specification, synthesizing the strengths of both into a unified, industry-leading prompt and architecture.

---

## 1. Deep Side-by-Side Comparison

| Dimension | Current Jobryt AI Prompt (`prompts/resume-tailoring.txt`) | Provided Skill Specification (`Tailored Resume Generator`) | Analysis & Recommendation |
| :--- | :--- | :--- | :--- |
| **Execution Context** | **Autonomous / Zero-Friction:** Ingests candidate profile JSON and scraped job description, returning structured JSON for 1-click ATS PDF generation and cover letter copying. | **Interactive / Conversational:** Chatbot style asking the user for background, job descriptions, and format preferences. | **Adopt Jobryt's automated paradigm.** Jobryt is an autonomous pipeline; prompts must work without interactive user questioning while preserving all tailoring intelligence. |
| **Industry & Career Scope** | **Universal (100% General):** Explicitly calibrated for any career worldwide (Tech, Healthcare, Finance, Marketing, Operations, Trades, Legal, HR, etc.). | **Implicitly Tech/Business Focused:** Examples center on Data Analyst and Software Engineer roles. | **Preserve Jobryt's universal scope.** Our multi-discipline taxonomy and domain bridging must remain universal to support any career in the world. |
| **Job Description Parsing** | High-level directive to mirror high-value industry keywords and solve core operational challenges. | **3-Tier Requirement Priority Mapping:**<br>• Priority 1: Critical requirements (deal-breakers)<br>• Priority 2: Important qualifications (strongly desired)<br>• Priority 3: Nice-to-haves & bonus competencies | **Adopt the 3-Tier Priority Mapping.** This provides clearer instruction to the LLM on which keywords MUST appear in the summary and cover letter. |
| **Summary Architecture** | General guidance to produce 3-4 powerful sentences in executive style. | **Formulaic Professional Summary:**<br>• Lead with years of experience in target role/field<br>• Highlight top 3-4 required skills from posting<br>• State unique value proposition and quantified impact | **Adopt the Formulaic Summary.** Gives the LLM a rigid, high-converting skeleton that guarantees consistency across models. |
| **Experience Bullet Formula** | General focus on quantifiable outcomes, leadership, and collaboration. | **Action-Verb Architecture:**<br>`[Action Verb] + [What/Tool] + [How/Why] + [Result/Impact (% / $ / time / scale)]`<br>Reverse-chronological emphasis on recent, relevant impact. | **Adopt the Bullet Formula.** Explicitly instructs the LLM on how to frame accomplishments with measurable results. |
| **ATS Keyword Optimization** | General directive to achieve top ATS scores. | **Dual-Term ATS Precision:**<br>Include both acronyms and expanded terms (`SQL (Structured Query Language)`, `KPIs (Key Performance Indicators)`, `EHR`, `A/B testing`) to maximize keyword matches. | **Adopt Dual-Term Syntax.** Substantially improves keyword parsing match rates across diverse applicant tracking systems. |
| **Cover Letter Structure** | 3 structured paragraphs (Hook, Evidence, Low-friction close). | 3 structured paragraphs with explicit focus on company mission and addressing top 2 requirements. | **Harmonize Both.** The 3-paragraph structure is identical; we strengthen paragraph 2 to explicitly answer Priority 1 job requirements. |
| **Security & Factual Integrity** | Strict prompt injection resistance and zero-fabrication anchor for background checks. | Do not fabricate experience; focus on truthful transferable skills. | **Preserve Jobryt's strict injection resistance.** Crucial when ingesting untrusted third-party job postings from the web. |
| **Value-Added Strategic Assets** | Generates summary and cover letter. | Provides interview preparation talking points and candidate strength highlights. | **Add `interview_talking_points` & `key_matching_strengths` to the output JSON.** Persisted in `data/tailored/<job_id>/resume.json` to power application card recruiter intelligence. |

---

## 2. Key Synthesis Decisions
1. **Merge Architecture:** Combine Jobryt's universal multi-industry framework, injection defenses, and strict JSON contract with the skill's 3-tier requirement prioritization, formulaic summary structure, dual-term ATS optimization, and action-verb impact formula.
2. **Synchronize Pipeline Engine:** Update `scripts/engine/tailor-engine.js` so its inline prompt is fully aligned with `prompts/resume-tailoring.txt`, eliminating discrepancies between the two files.
3. **Preserve Regression Safety:** Retain exact key phrases required by `tests/test-phase51-prompt-optimization-and-high-yield.test.js` (`Healthcare & Clinical:`, `Finance & Accounting:`, `Marketing & Commercial:`, `Operations & Supply Chain:`).
