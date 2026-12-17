-- One-time import of the website content that used to live in src/data/*.ts
-- (news, publications, events, partners). Images keep their path on the main
-- website until they are moved to Cloudflare (team area, Website).

insert into public.website_news (slug, title, date, excerpt, body, image_url, image_alt, cities, programs, tags, published) values
  ('frankfurt-chapter-announced', 'The third chapter of OneAIM has begun!', '2026-08-09', 'OneAIM goes Frankfurt!', 'After establishing ourselves in Aachen last year, we are proud to announce that Frankfurt is the next step in our journey!

Together with Goethe University Frankfurt, Frankfurt School, and TU Darmstadt, we are excited to connect with many new students from different fields, all sharing one common mission: improving the future of healthcare!

We are happy to see our network growing and can’t wait to discover all the new adventures and opportunities that await us in our new location.

Over the next week, we’ll give you a closer look at what we have in store for you. So make sure to follow our socials and stay tuned!', '/images/news/oneaim-logo.png', 'The OneAIM logo', array['frankfurt']::text[], array['aim-connect']::text[], '{}', true),
  ('aachen-semester-wrapup-2026', 'Semester Wrap-Up Aachen', '2026-08-19', 'Let''s take a look back at what we achieved during our first batch in Aachen!', 'It all started with our Kickoff Weekend in April, where we brought together 16 highly motivated students from diverse academic backgrounds in Berlin to visit three innovative MedTech startups.

What followed were eight exciting weeks full of insights into the world of MedTech, from research and industry to startups. Our participants also had the opportunity to develop their skills in creating and pitching ideas during our Makeathon workshops.

Our Summit in cooperation with CSI Aachen marked the grand finale of our first batch. It gave our students the chance to pitch their ideas in front of an expert jury and the audience, followed by a shared buffet where everyone could connect and wrap up the program together.

A huge thank you to everyone who made this program possible. From our visiting partners to our participants: without you, this program wouldn’t have been possible!

Applications for the next batch will open soon, and we already have some exciting things in store for you. So stay tuned!', '/images/news/aachen-wrapup-2026.jpg', 'The first Aachen batch with their certificates at the OneAIM x CSI Summit', array['aachen']::text[], array['aim-connect']::text[], array['Wrap-Up']::text[], true),
  ('aachen-summit-makeathon-2026', 'Summit & Makeathon Aachen 2026', '2026-06-30', 'CSI x OneAIM Summit Summer 2026', 'After an intensive Makeathon weekend, our participants had the opportunity to present the results of their semester projects on our Summit hosted together with CSI Aachen!

During the semester, they worked in small teams with different academic backgrounds to figure out solutions in the area of intelligent wearables, AI-based healthcare chatbots and software monitoring your vital status. All of these problems were real challenges given by our partners.

In the end, the idea of an app assisting women during menopause convinced our expert jury the most and earned the first prize. After the presentations, our participants, jury members and the OneAIM team had the opportunity to get together at our buffet and talk together in a relaxed atmosphere.

A huge thank you to everyone who supported our program during this semester, including our visit partners, the jury members, CSI Aachen and of course our participants who enriched our program with their creativity!

We are already looking forward to the upcoming programs and events!', '/images/news/aachen-summit-2026.jpg', 'The audience at the OneAIM x CSI Summit in Aachen', array['aachen']::text[], array['aim-connect']::text[], array['Makeathon']::text[], true),
  ('munich-summit-makeathon-2026', 'Summit & Makeathon Munich 2026', '2026-06-30', 'OneAIM Summit Summer 2026', 'It all began with our Kickoff at the Strategy& office, where the HealthTech challenge was introduced, teams came together and the evening continued over dinner. In the following weeks, our batch participants had the opportunity to develop their ideas together to make them ready for the big stage.

Today, everything came together and each team delivered brilliant pitches of their solutions of real-world healthcare problems. In addition to that, our keynote speakers Simone M. Giehl (Strategy& Manager Pharma & LifeScience) and Jennifer Altomonte (Managing Director & CSO, Fusix Biotech) provided us with inspiring insights into their experience in MedTech.

To everyone who joined, pitched, or simply showed up curious: Thank you for making this year''s OneAIM Summit such a great evening!', '/images/news/munich-summit-2026.jpg', 'The winning teams with flowers on stage at the OneAIM Summit Summer 26', array['munich']::text[], array['aim-connect']::text[], array['Makeathon']::text[], true),
  ('aim-code-summer-2026-recap', 'AIM Code Summer 2026 Recap', '2026-07-14', 'Another successful semester with AIM Code has officially wrapped up!', 'With our AIM Code program, we offer elective courses for preclinical medical students and a CodeLab open to all students interested in learning programming.

During this semester, we accompanied and assisted our participants on their journey from writing their very first lines of Python to training their first Convolutional Neural Network and diving into Deep Learning.

Thank you to our teaching team consisting of Jonathan Welte, Michael Röhrl, Nikita Z., Martin Zborowski, Rafi Al Attrach and Rajna Fani who made this program possible. We are already looking forward to next semester, when the AIM Code program will also arrive at our fellows in Aachen!', '/images/about/codelab.jpg', 'Students in an AIM Code programming course', array['munich']::text[], array['aim-code']::text[], array['Event']::text[], true),
  ('aim-innovate-winter-2025-recap', 'AIM Innovate Winter 2025/26 Recap', '2026-05-18', 'Let''s take a step back and revisit our journey across the MedTech innovation landscape!', 'With our AIM Innovate program, we want to introduce our participants into the end-to-end journey of innovation in healthcare: From legal foundations and regulatory pathways to venture capital, product development and digital therapies!

This year, we went from patent law firms (Bardehle Pagenberg) to clinical trials (Brainlab) and regulatory institutions (TÜV SÜD) before exploring the entrepreneurial side of healthcare with Restone and Ebenbuild. Finally, we had the opportunity at Smith+Nephew and Cogthera to explore how innovation translated into real patient outcomes.

A huge thank you to all partners and participants without whom this program would not have been possible!', '/images/innovate/week-06-vc.jpg', 'AIM Innovate venture capital session', array['munich']::text[], array['aim-innovate']::text[], array['Conference', 'Partnership']::text[], true),
  ('start-labs-medtech-2026', 'START Labs: MedTech Edition', '2026-05-17', 'OneAIM meets START Munich!', 'At the Launch Night, OneAIM and START Munich brought together 2x more participants than last year and the event was fully booked 3 days in advance.

Following the keynotes on building and scaling in MedTech by Dr. Nicolai Heinzelmann (TUM Venture Labs) and Hannes Funk (Cogthera), the presenters started to pitch their fascinating startup concepts:

Together with Helmholtz Munich, presented by Matthias Hehr: How do you build a “control tower” for clinical AI ensuring models remain safe and reliable long after deployment inside hospitals?

Together with LMU Klinikum München, presented by Prof. Dr. Solveig Vieluf, Prof. Dr. Stefan Brunner and Iraklis Kolokas: How do you turn a smartphone into a biomechanical lab, detecting injury risks in runners in real training conditions?

Together with Custom Surgical: How do you bring AI directly into ophthalmic microsurgery tracking instruments in 3D, analyzing movement efficiency, and detecting deviations in real time?

These are not feature ideas. They are entry points into systems that affect millions.', '/images/news/start-labs-2026.jpg', 'The audience at the START Labs MedTech Edition launch night', array['munich']::text[], '{}', '{}', true),
  ('aachen-kickoff-summer-2026', 'AIM Connect Aachen Kickoff Summer 2026', '2026-05-03', 'Startup Visits & Insights into the World of AI in Medicine', 'Last weekend, the first AIM Connect Aachen batch ever started gaining insights into the world of AI in medicine and MedTech!

During our stay in Berlin, we had our first visit at SynagenAI where Dyke Ferber and Christiane Höper introduced us into the process of tumor board preparation and methods for AI to tackle this problem.

At Amboss, we got hosted by their CEO and founder Madjid Salimi and their head of AI Valentin von Seggern. There we also met our fellows from OneAIM Munich for the first time. In a warm atmosphere (and unlimited drinks and homemade Argentinian barbecue for 70 students!) they gave us an insight into how Amboss is moving from a small medical student study to a clinical AI partner for doctors.

Our last visit was Elucid, a social medicine startup that provides healthcare and health insurance to over 100,000 farmers in globally underserved areas. There Julius Emmerich gave us insights into how a startup can have large social impact while still operating economically.

Overall, it was an amazing weekend with awesome people! We are really looking forward to all upcoming events!', '/images/news/aachen-kickoff-2026.jpg', 'The AIM Connect cohorts in front of the BIH Charité building in Berlin', array['aachen']::text[], array['aim-connect']::text[], array['Kickoff']::text[], true),
  ('aachen-chapter-announced', 'OneAIM is coming to Aachen!', '2025-10-20', 'Next semester, we will have an AIM Connect program in Aachen for the very first time!', 'After having launched in Munich in 2023, we can finally announce that the second chapter has officially started in Aachen! Just like our fellows in Munich, our AIM Connect program will consist of various workshops and visits in industry, research and startups with focus on MedTech.

We aim to bring together motivated students from medicine, business, engineering and related fields who are interested in shaping the future of healthcare. More information will follow soon, so stay tuned!', '/images/news/oneaim-logo.png', 'The OneAIM logo', array['aachen']::text[], '{}', array['Announcement']::text[], true)
on conflict (slug) do nothing;

insert into public.website_publications (slug, title, authors, year, kind, badge, description, body, image_url, image_alt, link_label, link_url, published) values
  ('ai-in-medicine-book-2025', 'The first OneAIM book is out now!', array['T. Wiegand', 'L. Velezmoro']::text[], 2025, 'Book', 'New release', 'A hands-on introduction to the AI algorithms that matter in medicine, from the underlying mathematics to Python code you can run yourself.', 'Most introductions to medical AI stop at the level of analogy. This one does not: it explains the algorithms that matter in medicine in plain terms, then shows the mathematics underneath them and the code that implements them.

The book moves from foundational concepts through the mathematical principles to Python programming, with code examples throughout. A recurring theme is error identification: recognising where a model has gone wrong, and why a good-looking result may not survive contact with clinical data.

It is written for medical students, researchers and practitioners who want to analyse medical data themselves, or to build AI-based tools rather than only evaluate them. No prior programming background is assumed.

Published as "Künstliche Intelligenz in der Medizin: Anwendungen, Algorithmen und Programmierung" by Urban & Fischer / Elsevier (ISBN 978-3-437-41208-0).', '/images/publications/oneAimBook1.jpeg', 'Tim Wiegand and Laura Velezmoro holding their book Künstliche Intelligenz in der Medizin', 'Buy the book', 'https://shop.elsevier.de/kuenstliche-intelligenz-in-der-medizin-anwendungen-algorithmen-und-programmierung-9783437412080.html', true)
on conflict (slug) do nothing;

insert into public.website_events (slug, title, date, end_date, date_label, city, venue, text, image_url, image_alt, register_url, recap_url, published) values
  ('winter-summit-2025', 'OneAIM Winter Summit 2025', date '2025-02-28', null::date, null, 'munich', null, null, '/images/events/winter-summit-2025.jpg', null, null, null, true),
  ('ai-for-health-conference-2024', 'AI for Health Conference', date '2024-11-21', date '2024-11-24', null, 'munich', null, null, '/images/events/ai-for-health-conference-2024.jpg', null, null, null, true),
  ('game-tli-summit-2024', 'GAME Translational Learning Initiative Summit', date '2024-11-11', date '2024-11-13', null, 'munich', null, null, '/images/events/game-tli-summit-2024.jpg', null, null, null, true),
  ('summer-summit-2024', 'OneAIM Summer Summit 2024', date '2024-06-02', null::date, null, 'munich', null, null, '/images/events/summer-summit-2024.jpg', null, null, null, true),
  ('ai-data-science-medical-faculty-2024', 'AI and Data Science at the Medical Faculty', date '2024-01-20', null::date, null, 'munich', null, null, '/images/events/ai-data-science-medical-faculty-2024.jpg', null, null, null, true),
  ('lecture-series-ki-in-der-medizin-2023', 'Lecture series "KI in der Medizin"', date '2023-10-01', date '2024-02-28', 'Oct 2023 to Feb 2024', 'munich', null, null, '/images/events/lecture-series-ki-in-der-medizin-2023.jpg', null, null, null, true),
  ('data-analytics-healthcare-bcg-2023', 'Data & Analytics in Healthcare, OneAIM x BCG', date '2023-06-02', null::date, null, 'munich', null, null, '/images/events/data-analytics-healthcare-bcg-2023.jpg', null, null, null, true),
  ('insaight-entrepreneurial-minds-2022', 'InsAIght Entrepreneurial Minds', date '2022-10-01', date '2023-02-28', 'Oct 2022 to Feb 2023', 'munich', null, null, '/images/events/insaight-entrepreneurial-minds-2022.jpg', null, null, null, true),
  ('symposium-ai-in-healthcare-2021', 'Symposium on AI in Healthcare', date '2021-11-12', date '2021-11-13', '12 & 13 Nov 2021', 'munich', null, null, '/images/events/symposium-ai-in-healthcare-2021.jpg', null, null, null, true)
on conflict (slug) do nothing;

insert into public.website_partners (slug, name, type, on_landing, logo_url, website, sort_order, published) values
  ('tum', 'TUM', 'sponsor', true, '/images/partners/tum.png', 'https://www.tum.de', 1, true),
  ('brainlab', 'Brainlab', 'partner', true, '/images/partners/brainlab.png', 'https://www.brainlab.com', 2, true),
  ('helmholtz', 'Helmholtz Munich', 'partner', false, '/images/partners/helmholtz.png', 'https://www.helmholtz-munich.de', 3, true),
  ('klinikum-rechts-der-isar', 'Klinikum rechts der Isar', 'partner', false, '/images/partners/Klinikum_rechts_der_Isar_logo.svg', 'https://www.mri.tum.de', 4, true),
  ('floy', 'Floy', 'partner', false, '/images/partners/floy.png', 'https://www.floy.com', 5, true),
  ('smart-reporting', 'Smart Reporting', 'partner', false, '/images/partners/smart-reporting.png', 'https://smart-reporting.com', 6, true),
  ('ryver-ai', 'Ryver AI', 'partner', false, '/images/partners/ryver-ai.png', 'https://ryver.ai', 7, true),
  ('simon-kucher', 'Simon-Kucher', 'partner', false, '/images/partners/simon-kucher.svg', 'https://www.simon-kucher.com', 8, true),
  ('unternehmertum', 'UnternehmerTUM', 'partner', false, '/images/partners/unternehmertum.webp', 'https://www.unternehmertum.de', 9, true),
  ('tuev-sued', 'TÜV SÜD', 'partner', false, '/images/partners/tuev-sued.svg', 'https://www.tuvsud.com', 10, true),
  ('csi-aachen', 'CSI', 'sponsor', false, '/images/partners/csi_logo.svg', 'https://care4innovation.de/', 11, true),
  ('yzr-capital', 'YZR Capital', 'partner', false, '/images/partners/yzr-capital.jpeg', 'https://yzr.vc', 12, true),
  ('ocumeda', 'Ocumeda', 'partner', false, '/images/partners/ocumeda.png', 'https://www.ocumeda.com', 13, true),
  ('strategyand', 'Strategy&', 'sponsor', false, '/images/partners/strategyand.png', 'https://www.strategyand.pwc.com', 14, true),
  ('teleclinic', 'TeleClinic', 'partner', false, '/images/partners/teleclinic.png', 'https://www.teleclinic.com', 15, true),
  ('tum-venture-labs', 'TUM Venture Labs', 'partner', false, '/images/partners/tum-venture-labs.jpg', 'https://www.tum-venture-labs.de', 16, true),
  ('avelios', 'Avelios Medical', 'partner', true, '/images/partners/avelios.png', 'https://www.avelios.com', 17, true),
  ('zeiss', 'ZEISS', 'partner', true, '/images/partners/zeiss.png', 'https://www.zeiss.de', 18, true),
  ('elsevier', 'Elsevier', 'partner', false, '/images/partners/elsevier.svg', 'https://www.elsevier.com', 19, true),
  ('amino-collective', 'Amino Collective', 'partner', false, '/images/partners/amino-collective.jpg', 'https://www.aminocollective.com', 20, true),
  ('heal-capital', 'Heal Capital', 'partner', false, '/images/partners/heal-capital.jpg', 'https://www.healcapital.com', 21, true),
  ('flatiron', 'Flatiron Health', 'partner', false, '/images/partners/flatiron.webp', 'https://flatiron.com', 22, true),
  ('avi-medical', 'Avi Medical', 'partner', false, '/images/partners/avi-medical.webp', 'https://www.avimedical.com', 23, true),
  ('umontreal', 'Université de Montréal', 'partner', false, '/images/partners/umontreal.png', 'https://www.umontreal.ca', 24, true),
  ('fgcu', 'Florida Gulf Coast University', 'partner', false, '/images/partners/fgcu.png', 'https://www.fgcu.edu', 25, true),
  ('dpma', 'DPMA', 'partner', false, '/images/partners/dpma.gif', 'https://www.dpma.de', 26, true),
  ('stmwk-bayern', 'StMWK Bayern', 'partner', false, '/images/partners/stmwk-bayern.jpg', 'https://www.stmwk.bayern.de', 27, true),
  ('bmg', 'Bundesministerium für Gesundheit', 'partner', false, '/images/partners/bmg.png', 'https://www.bundesgesundheitsministerium.de', 28, true),
  ('lmu', 'LMU München', 'sponsor', true, '/images/partners/lmu.svg', 'https://www.lmu.de', 29, true),
  ('nus', 'NUS', 'partner', false, '/images/partners/nus.svg', 'https://nus.edu.sg', 30, true),
  ('amboss', 'AMBOSS', 'partner', true, '/images/partners/amboss.svg', 'https://www.amboss.com', 31, true),
  ('aws', 'Amazon Web Services', 'partner', false, '/images/partners/aws.svg', 'https://aws.amazon.com', 32, true),
  ('bardehle-pagenberg', 'Bardehle Pagenberg', 'partner', false, '/images/partners/bardehle-pagenberg.jpg', 'https://www.bardehle.com', 33, true),
  ('bonescreen', 'bonescreen', 'partner', false, '/images/partners/bonescreen.svg', 'https://www.bonescreen.de', 34, true),
  ('certhub', 'CertHub', 'partner', false, '/images/partners/certhub.svg', 'https://www.certhub.de', 35, true),
  ('cogthera', 'cogthera', 'partner', false, '/images/partners/cogthera.png', 'https://cogthera.de', 36, true),
  ('curevision', 'CureVision', 'partner', false, '/images/partners/curevision.svg', 'https://curevision.de', 37, true),
  ('custom-surgical', 'Custom Surgical', 'partner', false, '/images/partners/custom-surgical.png', 'https://customsurgical.co', 38, true),
  ('deepc', 'deepc', 'partner', false, '/images/partners/deepc.svg', 'https://deepc.ai', 39, true),
  ('ebenbuild', 'Ebenbuild', 'partner', false, '/images/partners/ebenbuild.png', 'https://ebenbuild.com', 40, true),
  ('google', 'Google', 'partner', true, '/images/partners/google.svg', 'https://www.google.com', 41, true),
  ('heartflow', 'HeartFlow', 'partner', false, '/images/partners/heartflow.svg', 'https://www.heartflow.com', 42, true),
  ('heidi-health', 'Heidi Health', 'partner', true, '/images/partners/heidi-health.svg', 'https://www.heidihealth.com', 43, true),
  ('iatros', 'iATROS', 'partner', false, '/images/partners/iatros.svg', 'https://i-atros.com', 44, true),
  ('labor-becker', 'Labor Becker', 'partner', false, '/images/partners/labor-becker.svg', 'https://www.labor-becker.de', 45, true),
  ('plug-and-play', 'Plug and Play', 'partner', false, '/images/partners/plug-and-play.png', 'https://www.plugandplaytechcenter.com', 46, true),
  ('redstone', 'Redstone', 'partner', false, '/images/partners/redstone.webp', 'https://www.redstone.vc', 47, true),
  ('smith-nephew', 'Smith+Nephew', 'partner', true, '/images/partners/smith-nephew.svg', 'https://www.smith-nephew.com', 48, true),
  ('sorealert', 'SoreAlert', 'partner', false, '/images/partners/sorealert.png', 'https://www.sorealert.com', 49, true),
  ('speedinvest', 'Speedinvest', 'partner', false, '/images/partners/speedinvest.svg', 'https://www.speedinvest.com', 50, true),
  ('start-munich', 'START Munich', 'partner', false, '/images/partners/start-munich.png', 'https://www.startmunich.de', 51, true),
  ('wacker', 'Wacker Chemie', 'partner', false, '/images/partners/wacker.svg', 'https://www.wacker.com', 52, true),
  ('uk-aachen', 'Uniklinik RWTH Aachen', 'partner', false, '/images/partners/uk-aachen.svg', 'https://www.ukaachen.de', 53, true),
  ('rwth-aachen', 'RWTH Aachen', 'partner', true, '/images/partners/rwth-aachen.svg', 'https://www.rwth-aachen.de', 54, true),
  ('elucid', 'Elucid', 'partner', false, '/images/partners/elucid.svg', 'https://www.elucid.social', 55, true),
  ('synagen-ai', 'SynagenAI', 'partner', false, '/images/partners/synagen-ai.svg', 'https://synagen.ai', 56, true),
  ('meditec', 'mediTEC RWTH Aachen', 'partner', false, '/images/partners/meditec.png', 'https://www.meditec.hia.rwth-aachen.de/en/', 57, true),
  ('vivalyx', 'Vivalyx', 'partner', false, '/images/partners/vivalyx.png', 'https://vivalyx.com', 58, true),
  ('harvard', 'Harvard University', 'partner', true, '/images/partners/harvard.png', 'https://hsph.harvard.edu/ala/faculty/leo-anthony-celi/', 59, true),
  ('imperial', 'Imperial College London', 'partner', false, '/images/partners/imperial-crest.png', 'https://profiles.imperial.ac.uk/f.rodriguez', 60, true),
  ('digitalhub-aachen', 'digitalHUB Aachen', 'partner', false, '/images/partners/digitalhub-aachen.svg', 'https://digitalhub.de', 61, true),
  ('virdx', 'Virdx', 'partner', false, '/images/partners/virdxinc_logo.jpg', 'https://www.virdx.com/', 62, true),
  ('quantco', 'QuantCo', 'partner', false, '/images/partners/quantco.svg', 'https://www.quantco.com/', 63, true),
  ('mirantus-health', 'Mirantus Health', 'partner', false, '/images/partners/mirantus_logo_grun.jpg', 'https://www.mirantus.com/', 64, true),
  ('cinven', 'Cinven', 'partner', false, '/images/partners/cinven.svg', 'https://www.cinven.com/', 65, true),
  ('nordic-capital', 'Nordic Capital', 'partner', false, '/images/partners/nordic-capital.svg', 'https://www.nordiccapital.com/', 66, true),
  ('uniklinikum-frankfurt', 'Uniklinikum Frankfurt', 'partner', false, '/images/partners/uniklinikum-frankfurt.svg', 'https://www.kgu.de/', 67, true),
  ('futury', 'Futury', 'partner', false, '/images/partners/futury.png', 'https://www.futury.eu/', 68, true),
  ('goethe-university', 'Goethe University Frankfurt', 'partner', false, '/images/universities/goethe-uni.svg', 'https://www.uni-frankfurt.de/', 69, true)
on conflict (slug) do nothing;

-- ── Team: compare the former website list with team_members ─────────────────
create temporary table site_team (name text, city text, dept text, role text, position text, photo text, linkedin text, shown boolean);
insert into site_team values
  ('Nick Breit', 'munich', 'Board', 'president', null, 'https://one-aim.org/images/team/nick-breit.jpg', 'https://www.linkedin.com/in/nick-breit/', true),
  ('Ahmed Ghaleb', 'munich', 'Board', 'president', 'Vice-President | Board', 'https://one-aim.org/images/team/ahmed-ghaleb.jpg', 'https://www.linkedin.com/in/ahmedghaleb/', true),
  ('Gertrūda Bazytė', 'munich', 'AIM Connect', 'lead', null, 'https://one-aim.org/images/team/gertruda-bazyte.jpg', 'https://www.linkedin.com/in/gertruda-bazyte/', true),
  ('Raphael Franzen', 'munich', 'AIM Innovate', 'lead', null, 'https://one-aim.org/images/team/raphael-franzen.jpg', 'https://www.linkedin.com/in/raphael-franzen-7b88b3256/', true),
  ('Jimin Nam', 'munich', 'AIM Code', 'lead', null, 'https://one-aim.org/images/team/jimin-nam.jpg', 'https://www.linkedin.com/in/jimin-nam/', true),
  ('Ali Allameh', 'munich', 'Finance & Legal', 'lead', null, 'https://one-aim.org/images/team/ali-allameh.jpg', 'https://www.linkedin.com/in/ali-allameh/', true),
  ('Anna Hohlweger', 'munich', 'Marketing', 'lead', null, 'https://one-aim.org/images/team/anna-hohlweger.jpg', 'https://www.linkedin.com/in/anna-hohlweger/', true),
  ('Nadejda Babina', 'munich', 'Partnerships', 'lead', null, 'https://one-aim.org/images/team/nadejda-babina.jpg', 'https://www.linkedin.com/in/nadejda-b-0b3b81243/', true),
  ('Maren Raab', 'munich', 'Community & Recruitment', 'lead', null, 'https://one-aim.org/images/team/maren-raab.jpg', 'https://www.linkedin.com/in/maren-raab/', true),
  ('Eva Wanninger', 'munich', 'Community & Recruitment', 'lead', 'Co-Team Lead | Community & Recruitment', 'https://one-aim.org/images/team/eva-wanninger.jpg', 'https://www.linkedin.com/in/eva-wanninger/', true),
  ('Alessia de Carlo', 'munich', 'AIM Connect', 'member', null, 'https://one-aim.org/images/team/alessia-de-carlo.jpg', 'https://www.linkedin.com/in/alessiadecarlo/', false),
  ('Alvaro Acevedo', 'munich', 'AIM Connect', 'member', null, 'https://one-aim.org/images/team/alvaro-acevedo.jpeg', 'https://www.linkedin.com/in/alvaro-acevedo-06006629a/', true),
  ('Andreas Nibler', 'munich', 'AIM Connect', 'member', null, null, 'https://www.linkedin.com/in/andreas-nibler-172697273', true),
  ('Daniel Centelles Steiger', 'munich', 'AIM Connect', 'member', null, 'https://one-aim.org/images/team/daniel-steiger.jpeg', 'https://www.linkedin.com/in/daniel-centelles-steiger-b8725a245', true),
  ('Denisa Pitzl', 'munich', 'AIM Connect', 'member', null, 'https://one-aim.org/images/team/denisa-pitzl.jpg', 'https://www.linkedin.com/in/denisa-pitzl-24aa02222', true),
  ('Jona von Reischach', 'munich', 'AIM Connect', 'member', null, 'https://one-aim.org/images/team/jona-reischach.jpeg', 'https://www.linkedin.com/in/jona-von-reischach-535004391', true),
  ('Jonas Laoudi', 'munich', 'AIM Connect', 'member', null, 'https://one-aim.org/images/team/jonas-laoudi.jpg', 'https://www.linkedin.com/in/jonas-laoudi', true),
  ('Julius Müller', 'munich', 'AIM Connect', 'member', null, null, null, false),
  ('Just Polls', 'munich', 'AIM Connect', 'member', null, null, null, false),
  ('Laurenz Stastka', 'munich', 'AIM Connect', 'member', null, 'https://one-aim.org/images/team/laurenz-stastka.png', 'https://www.linkedin.com/in/laurenz-stastka-685103221', true),
  ('Marius Moldovan', 'munich', 'AIM Connect', 'member', null, 'https://one-aim.org/images/team/marius-moldovan.jpg', 'https://www.linkedin.com/in/marius-moldovan-405151231', true),
  ('Niklas Kronewiter', 'munich', 'AIM Connect', 'member', null, 'https://one-aim.org/images/team/niklas-kronewiter.jpeg', 'https://www.linkedin.com/in/niklaskronewiter/en', true),
  ('Pia', 'munich', 'AIM Connect', 'member', null, null, null, false),
  ('Samira Saidova', 'munich', 'AIM Connect', 'member', null, null, 'https://www.linkedin.com/in/samira-s-96029a325', true),
  ('Till Sobottka', 'munich', 'AIM Connect', 'member', null, null, 'https://www.linkedin.com/in/till-sobottka-549140272', false),
  ('Viktoria Bals', 'munich', 'AIM Connect', 'member', null, null, 'https://www.linkedin.com/in/viktoria-josephine-bals-043689382', true),
  ('Yanqin Ma', 'munich', 'AIM Connect', 'member', null, null, null, false),
  ('Lili Song', 'munich', 'AIM Connect', 'member', null, null, null, true),
  ('Eliane Bähre', 'munich', 'AIM Innovate', 'member', null, 'https://one-aim.org/images/team/eliane-baehre.jpg', 'https://www.linkedin.com/in/eliane-baehre', true),
  ('Jannis Kornilakis', 'munich', 'AIM Innovate', 'member', null, null, 'https://www.linkedin.com/in/jannis-kornilakis-b13782341', true),
  ('Kaidi Qu', 'munich', 'AIM Innovate', 'member', null, null, null, true),
  ('Lea Schleemann', 'munich', 'AIM Innovate', 'member', null, null, null, true),
  ('Magali Fischbach', 'munich', 'AIM Innovate', 'member', null, null, null, true),
  ('Manuel Reiter', 'munich', 'AIM Innovate', 'member', null, 'https://one-aim.org/images/team/manuel-reiter.jpg', 'https://www.linkedin.com/in/manuel-reiter-351912381', true),
  ('Varvara Danylchenko', 'munich', 'AIM Innovate', 'member', null, null, null, true),
  ('Dominik Schopper', 'munich', 'AIM Innovate', 'member', null, null, null, true),
  ('Charlotte Heuberger', 'munich', 'AIM Innovate', 'member', null, null, null, true),
  ('Annik Arnold', 'munich', 'AIM Innovate', 'member', null, null, null, true),
  ('Maria Metodieva', 'munich', 'AIM Innovate', 'member', null, null, null, true),
  ('Laetitia Wandtke', 'munich', 'AIM Innovate', 'member', null, 'https://one-aim.org/images/team/laetitia-wandtke.jpg', 'https://www.linkedin.com/in/laetitia-wandtke/', true),
  ('Philipp Liedtke', 'munich', 'AIM Innovate', 'member', null, 'https://one-aim.org/images/team/philipp-liedtke.png', 'https://www.linkedin.com/in/philipp-liedtke/', true),
  ('Jonathan Welte', 'munich', 'AIM Code', 'member', null, null, 'https://www.linkedin.com/in/jonathan-welte-a8745b1a4/', true),
  ('Benedict Böhler', 'munich', 'AIM Code', 'member', null, null, null, true),
  ('Michael Röhrl', 'munich', 'AIM Code', 'member', null, 'https://one-aim.org/images/team/michael-roehrl.jpg', 'https://www.linkedin.com/in/michael-r%C3%B6hrl/', true),
  ('Leo Eckert', 'munich', 'AIM Code', 'member', null, 'https://one-aim.org/images/team/leo-eckert.jpg', 'https://www.linkedin.com/in/leo-eckert-6953a2222/', true),
  ('Florian Grabert', 'munich', 'AIM Code', 'member', null, null, null, true),
  ('Verona Miftari', 'munich', 'AIM Code', 'member', null, 'https://one-aim.org/images/team/verona-miftari.jpg', 'https://www.linkedin.com/in/verona-miftari-83172528a/', true),
  ('Esra Kocaarslan', 'munich', 'AIM Code', 'member', null, 'https://one-aim.org/images/team/esra-kocaarslan.jpg', 'https://www.linkedin.com/in/esra-kocaarslan-76892020a/', true),
  ('Nithin Balan', 'munich', 'AIM Code', 'member', null, 'https://one-aim.org/images/team/nithin-balan.jpg', 'https://www.linkedin.com/in/nithin-balan-02b026103', true),
  ('Kathryna Jornet', 'munich', 'Finance & Legal', 'member', null, null, 'https://www.linkedin.com/in/kathryna-jornet-107b283a2', true),
  ('Oscar Wiederhold', 'munich', 'Finance & Legal', 'member', null, 'https://one-aim.org/images/team/oscar-wiederhold.jpg', 'https://www.linkedin.com/in/oscar-wiederhold-lahoz-5964b02a6/', true),
  ('Kevin Gyojun Ku', 'munich', 'Finance & Legal', 'member', null, null, null, true),
  ('Kimia Hassanpour', 'munich', 'Finance & Legal', 'member', null, null, null, true),
  ('Sophie Ihrler', 'munich', 'Community & Recruitment', 'member', null, null, null, true),
  ('Sidney Radsak', 'munich', 'Community & Recruitment', 'member', null, null, null, true),
  ('Laura Bauer', 'munich', 'Community & Recruitment', 'member', null, 'https://one-aim.org/images/team/laura-bauer.jpeg', 'https://www.linkedin.com/in/laura-bauer-03863b279', true),
  ('Felix Möllmann', 'munich', 'Community & Recruitment', 'member', null, null, null, false),
  ('Felix Gillhuber', 'munich', 'Community & Recruitment', 'member', null, 'https://one-aim.org/images/team/felix-gillhuber.jpeg', 'https://www.linkedin.com/in/felix-gillhuber/', true),
  ('Viktoria Klein', 'munich', 'Partnerships', 'member', null, null, null, true),
  ('Maren Schreiber', 'munich', 'Partnerships', 'member', null, null, null, false),
  ('Paul Herr', 'munich', 'Partnerships', 'member', null, 'https://one-aim.org/images/team/paul-herr.png', 'https://www.linkedin.com/in/paul-e-herr/', true),
  ('Laura Niedermeier', 'munich', 'Partnerships', 'member', null, 'https://one-aim.org/images/team/laura-niedermeier.jpg', 'https://www.linkedin.com/in/laura-niedermeier-239086220', true),
  ('Lena Müller', 'munich', 'Partnerships', 'member', null, null, null, true),
  ('Jeanette Luu', 'munich', 'Marketing', 'member', null, null, null, true),
  ('Matthias Lutz', 'munich', 'Board', 'member', 'Co-Founder OneAIM', 'https://one-aim.org/images/team/matthias-lutz.jpg', 'https://www.linkedin.com/in/matthias-lutz', true),
  ('Finn Kosina', 'munich', 'Board', 'member', 'Co-Founder OneAIM', 'https://one-aim.org/images/team/finn-kosina.jpg', 'https://www.linkedin.com/in/finn-kosina/', true),
  ('Lucas Gildehaus', 'aachen', 'Board', 'president', null, 'https://one-aim.org/images/team/lucas-gildehaus.jpg', 'https://www.linkedin.com/in/lucas-gildehaus-0b3bba291/', true),
  ('Aliya Zwiens', 'aachen', 'Interview & Application Management', 'lead', null, 'https://one-aim.org/images/team/aliya-zwiens.jpg', null, true),
  ('Eric Hölpes', 'aachen', 'Social Media', 'lead', null, 'https://one-aim.org/images/team/eric-hoelpes.jpg', 'https://www.linkedin.com/in/eric-h%C3%B6lpes-07bb07337/', true),
  ('Jonathan Rempel', 'aachen', 'Finance & Legal', 'member', null, 'https://one-aim.org/images/team/jonathan-rempel.jpg', 'https://www.linkedin.com/in/jonathan-rempel-633418293/', true),
  ('Sebastian Ha', 'aachen', 'AIM Code', 'lead', null, 'https://one-aim.org/images/team/sebastian-ha.jpg', 'https://www.linkedin.com/in/hasebastian/', true),
  ('David Forster', 'aachen', 'Makeathon & Summit', 'lead', null, 'https://one-aim.org/images/team/david-forster.jpg', 'https://www.linkedin.com/in/codingdavid/', true),
  ('Alexander Mladenov', 'aachen', 'Partnerships', 'lead', null, 'https://one-aim.org/images/team/alexander-mladenov.jpg', 'https://www.linkedin.com/in/alexander-mladenov-8a961141b/', true),
  ('Yujin Song', 'aachen', 'Kickoff', 'lead', null, 'https://one-aim.org/images/team/yujin-song.jpg', 'https://www.linkedin.com/in/yujin-song-b341433a7/', true),
  ('Esther Hund', 'aachen', 'Sponsorship', 'lead', null, 'https://one-aim.org/images/team/esther-hund.jpeg', 'https://www.linkedin.com/in/e-hund/', true),
  ('Karl Kindermann', 'aachen', 'General', 'member', 'Member', 'https://one-aim.org/images/team/karl-kindermann.jpg', 'https://www.linkedin.com/in/karlkindermann/', true),
  ('Sven Mattus', 'aachen', 'Finance & Legal', 'lead', null, 'https://one-aim.org/images/team/sven-mattus.jpg', 'https://www.linkedin.com/in/sven-mattus-522494177/', true),
  ('Dr. Anton Dimroth', 'aachen', 'General', 'member', 'Member', 'https://one-aim.org/images/team/anton-dimroth.jpg', 'https://www.linkedin.com/in/anton-dimroth-35ba0aa8/', true),
  ('Constantin Lemler', 'aachen', 'General', 'member', 'Member', 'https://one-aim.org/images/team/constantin-lemler.jpg', 'https://www.linkedin.com/in/constantin-lemler/', true),
  ('Timo Klein', 'aachen', 'General', 'member', 'Member', 'https://one-aim.org/images/team/timo-klein.jpg', 'https://www.linkedin.com/in/timo-klein-327149353/', true),
  ('Adam Khizar', 'aachen', 'General', 'member', 'Member', 'https://one-aim.org/images/team/adam-khizar.jpg', null, true),
  ('Huang Lin', 'aachen', 'General', 'member', 'Member', 'https://one-aim.org/images/team/huang-lin.jpg', 'https://www.linkedin.com/in/huang-lin-b05628252/', true),
  ('Seiar Yousofi', 'aachen', 'General', 'member', 'Member', null, null, true),
  ('Julian Sandten', 'aachen', 'General', 'member', 'Member', null, 'https://www.linkedin.com/in/julian-sandten/', true),
  ('Zeynep Öztürk', 'aachen', 'General', 'member', 'Member', null, null, false),
  ('Medi Bergmann', 'frankfurt', 'Board', 'president', null, 'https://one-aim.org/images/team/medi-bergmann.jpg', 'https://www.linkedin.com/in/medi-bergmann-305644250', true),
  ('Maximilian Pfeiffer', 'frankfurt', 'Marketing', 'lead', 'Vice-President | Marketing', 'https://one-aim.org/images/team/maximilian-pfeiffer.jpg', 'https://www.linkedin.com/in/maximilian-pfeiffer-52576a1bb/', true),
  ('Paul Rössler', 'frankfurt', 'Community & Recruiting', 'lead', null, 'https://one-aim.org/images/team/paul-roessler.jpg', 'https://www.linkedin.com/in/paul-r%C3%B6ssler-925b301b7', true),
  ('Hendrik Noffke', 'frankfurt', 'Community & Recruiting', 'lead', null, 'https://one-aim.org/images/team/hendrik-noffke.jpg', 'https://www.linkedin.com/in/hendrik-noffke-6110542a2', true),
  ('Amelie Biallas', 'frankfurt', 'PR & Legal', 'lead', null, 'https://one-aim.org/images/team/amelie-biallas.jpg', null, true),
  ('Justus Fricke', 'frankfurt', 'AIM Connect', 'lead', null, 'https://one-aim.org/images/team/justus-fricke.jpg', 'https://www.linkedin.com/in/justus-fricke', true);

-- renamed on the website since the first import
update public.team_members set name = 'Nadejda Babina' where location_id = 'munich' and name = 'Nadja Babina';

-- joined since the first import
insert into public.team_members (name, location_id, role, department_id, photo_url, linkedin)
select s.name, s.city, 'lead', (select d.id from public.team_departments d where d.location_id = s.city and d.name = s.dept), s.photo, s.linkedin
from site_team s
where s.name = 'Esther Hund'
  and not exists (select 1 from public.team_members m where m.location_id = s.city and lower(m.name) = lower(s.name));

-- fill in photos and LinkedIn links the database doesn't have yet
update public.team_members m set photo_url = s.photo from site_team s
where m.location_id = s.city and lower(m.name) = lower(s.name) and m.photo_url is null and s.photo is not null;
update public.team_members m set linkedin = s.linkedin from site_team s
where m.location_id = s.city and lower(m.name) = lower(s.name) and m.linkedin is null and s.linkedin is not null;

-- Shown as before: only who was visible on the website until now
update public.team_members m set on_website = exists (
  select 1 from site_team s where s.city = m.location_id and lower(s.name) = lower(m.name) and s.shown);

do $$
declare r record;
begin
  for r in select s.name, s.city from site_team s where s.shown
           and not exists (select 1 from public.team_members m where m.location_id = s.city and lower(m.name) = lower(s.name)) loop
    raise notice 'on the website, not in the database: % (%)', r.name, r.city;
  end loop;
  for r in select m.name, m.location_id, m.status from public.team_members m where not m.on_website loop
    raise notice 'in the database, not shown on the website: % (%, %)', r.name, r.location_id, r.status;
  end loop;
  for r in select m.name, m.location_id, m.role as mr, s.role as sr, coalesce(d.name, '-') as md, s.dept as sd
           from public.team_members m join site_team s on s.city = m.location_id and lower(s.name) = lower(m.name)
           left join public.team_departments d on d.id = m.department_id
           where s.shown and m.status = 'active' and s.dept not in ('Board', 'General')
             and (m.role::text <> s.role or d.name is distinct from s.dept) loop
    raise notice 'different: % (%): database % / %, website % / %', r.name, r.location_id, r.mr, r.md, r.sr, r.sd;
  end loop;
end $$;
drop table site_team;
