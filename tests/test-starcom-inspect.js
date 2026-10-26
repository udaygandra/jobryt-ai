const { analyzeJobDescription } = require('../scripts/engine/jd-analyzer');
const starcomJd = `
Responsibilities:
Ingest disparate digital data sources across Paid, Owned and Earned Digital Media into a consolidated environment for tracking
Learn how to set up automated process for data extraction, via API, SFTP, SQL etc.
Extract, transform and load data for ingestion into business intelligence platforms
Learn how to build dashboards in business intelligence platforms
Build and deploy semi-automated Excel and PowerPoint digital reporting solutions such as campaign performance tracking
Provide the Planning and Buying teams with analysis, insights and data-informed recommendations from the aforementioned reporting areas
Opportunity to work across key business intelligence platforms for digital media, mainly Datorama
Translate strategy into implementation tactics Data mapping and enhancement
Create segments relevant to objectives that can be pushed to relevant destinations for activation
Translate objectives into digital media measurement plans
Analyze and report on campaign performance through standardized ad-server attribution models
Learn how to build simplistic algorithmic attribution models and implement them
Work alongside data scientists to deploy more complex algorithmic attribution models
Make data-informed recommendations for optimizing digital media and content
Opportunity to work on key attribution platforms such as Google’s Data-Driven Attribution model with DoubleClick, and proprietary Publicis Media platforms
Qualifications:
3-4 years’ experience in Digital Media in Planning/Buying and/or 1 – 2 years Data Science experience
Technically competent and capable of working with and learning new digital and tech platforms
Strong numerical and analytical skills
Demonstrated ability to convert data analysis into meaningful action for brands
Experience with or strong knowledge of ad servers and web analytics platforms such as DoubleClick, Adobe Media Optimizer, Sizmek, Google Analytics or Adobe Omniture
Effective written and verbal communication skills
Ability to cope under pressure and deliver to tight deadlines autonomously.
Additional Information
We’re committed to building a diverse and inclusive workplace. Accommodations are available throughout the hiring process upon request.Salary Transparency matters to us. The salary range for this position is $45 - 50k per year. Actual compensation within this range will be based on a variety of factors, including relevant experience, knowledge, skills, and applicable certifications. This range reflects what we reasonably expect to offer based on current market data.AI UseWe use artificial intelligence (AI) tools to support parts of our hiring process, such as reviewing applications or analyzing resumes. These tools assist our recruitment team but never replace human decision-making. We believe in a human-first approach, where your experience and potential are recognized by people.Starcom is an equal opportunity employer with a strong commitment to diversity and inclusion.
`;

const brief = analyzeJobDescription(starcomJd, 'Specialist, MarTech & Data Intelligence');
console.log('MUST HAVES (' + brief.keyphrases.filter(k => k.kind === 'must_have').length + '):');
console.log(brief.keyphrases.filter(k => k.kind === 'must_have').map(k => k.term));

module.exports = { starcomJd };
