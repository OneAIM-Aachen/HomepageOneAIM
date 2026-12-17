-- Members' departments were only kept in the website's own list (src/data/teamData.ts):
-- fill them in where the team area has none. Nothing that is set gets changed.
update public.team_members set name = 'Nadejda Babina',
  photo_url = coalesce(photo_url, 'https://one-aim.org/images/team/nadejda-babina.jpg'), linkedin = coalesce(linkedin, 'https://www.linkedin.com/in/nadejda-b-0b3b81243/'), on_website = true
where location_id = 'munich' and name = 'Nadja' and status = 'active';

with site (name, city, dept) as (values
  ('Alvaro Acevedo', 'munich', 'AIM Connect'),
  ('Andreas Nibler', 'munich', 'AIM Connect'),
  ('Daniel Centelles Steiger', 'munich', 'AIM Connect'),
  ('Denisa Pitzl', 'munich', 'AIM Connect'),
  ('Jona von Reischach', 'munich', 'AIM Connect'),
  ('Jonas Laoudi', 'munich', 'AIM Connect'),
  ('Laurenz Stastka', 'munich', 'AIM Connect'),
  ('Marius Moldovan', 'munich', 'AIM Connect'),
  ('Niklas Kronewiter', 'munich', 'AIM Connect'),
  ('Samira Saidova', 'munich', 'AIM Connect'),
  ('Viktoria Bals', 'munich', 'AIM Connect'),
  ('Lili Song', 'munich', 'AIM Connect'),
  ('Eliane Bähre', 'munich', 'AIM Innovate'),
  ('Jannis Kornilakis', 'munich', 'AIM Innovate'),
  ('Kaidi Qu', 'munich', 'AIM Innovate'),
  ('Lea Schleemann', 'munich', 'AIM Innovate'),
  ('Magali Fischbach', 'munich', 'AIM Innovate'),
  ('Manuel Reiter', 'munich', 'AIM Innovate'),
  ('Varvara Danylchenko', 'munich', 'AIM Innovate'),
  ('Dominik Schopper', 'munich', 'AIM Innovate'),
  ('Charlotte Heuberger', 'munich', 'AIM Innovate'),
  ('Annik Arnold', 'munich', 'AIM Innovate'),
  ('Maria Metodieva', 'munich', 'AIM Innovate'),
  ('Laetitia Wandtke', 'munich', 'AIM Innovate'),
  ('Philipp Liedtke', 'munich', 'AIM Innovate'),
  ('Jonathan Welte', 'munich', 'AIM Code'),
  ('Benedict Böhler', 'munich', 'AIM Code'),
  ('Michael Röhrl', 'munich', 'AIM Code'),
  ('Leo Eckert', 'munich', 'AIM Code'),
  ('Florian Grabert', 'munich', 'AIM Code'),
  ('Verona Miftari', 'munich', 'AIM Code'),
  ('Esra Kocaarslan', 'munich', 'AIM Code'),
  ('Nithin Balan', 'munich', 'AIM Code'),
  ('Kathryna Jornet', 'munich', 'Finance & Legal'),
  ('Oscar Wiederhold', 'munich', 'Finance & Legal'),
  ('Kevin Gyojun Ku', 'munich', 'Finance & Legal'),
  ('Kimia Hassanpour', 'munich', 'Finance & Legal'),
  ('Sophie Ihrler', 'munich', 'Community & Recruitment'),
  ('Sidney Radsak', 'munich', 'Community & Recruitment'),
  ('Laura Bauer', 'munich', 'Community & Recruitment'),
  ('Felix Gillhuber', 'munich', 'Community & Recruitment'),
  ('Viktoria Klein', 'munich', 'Partnerships'),
  ('Paul Herr', 'munich', 'Partnerships'),
  ('Laura Niedermeier', 'munich', 'Partnerships'),
  ('Lena Müller', 'munich', 'Partnerships'),
  ('Jeanette Luu', 'munich', 'Marketing'),
  ('Jonathan Rempel', 'aachen', 'Finance & Legal')
)
update public.team_members m set department_id = d.id
from site s join public.team_departments d on d.location_id = s.city and d.name = s.dept
where m.location_id = s.city and m.name = s.name and m.status = 'active' and m.role = 'member'
  and m.department_id is null and m.position is null;
