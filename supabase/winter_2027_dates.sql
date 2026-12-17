-- PCAL 2027 winter tournament: which dates work.
--
-- Run AFTER surveys_schema.sql (already in place for the 2026 awards).
-- The page is src/WinterSection.jsx, at /winter and /winterresults.
--
-- Safe to run again: it updates the wording in place and adds any date that
-- is missing. It never deletes a question or a date, because that would
-- delete the answers given to it. To drop a date once people have answered,
-- do it by hand and know what you are deleting.
--
-- Question positions are what the page reads, so do not renumber them:
--   0 dates   1 summer team   2 name   3 email   4 comments

begin;

do $$
declare
  v_owner  uuid;
  v_survey uuid;
  v_q      uuid;
  v_label  text;
  v_i      int;
  v_dates  text[] := array['Sun Jan 10', 'Sat Jan 23', 'Sat Jan 30', 'Sat Feb 6',
                           'Sun Feb 7', 'Sat Feb 20', 'Sun Feb 21'];
  v_teams  text[] := array['Hayward', 'Modesto', 'Pacific', 'Pleasanton', 'Sacramento',
                           'San Jose', 'I did not play this last summer.'];
begin
  select id into v_owner from auth.users where lower(email) = 'andrewishak@gmail.com';
  if v_owner is null then
    raise exception 'No auth user for andrewishak@gmail.com. Log in to pcaleague.com once first.';
  end if;

  insert into surveys (
    slug, title, description, status, anonymous, randomize_questions,
    one_response_per_device, show_results, show_text_answers,
    rate_limit_per_hour, require_auth, restrict_to_voters, created_by
  ) values (
    'winter-2027',
    '2027 Winter Tournament Interest Form',
    'Based on last year''s successful tourney, we''ll be doing a drafted tourney. But first we need to find the best date.',
    'open',
    true,     -- no account attached; the name is a question on the form
    false,
    true,     -- one answer per device
    'never',  -- only the owner sees answers
    false,
    60,
    false,    -- no login to answer
    false,
    v_owner
  )
  on conflict (slug) do update set
    title = excluded.title, description = excluded.description,
    status = excluded.status, updated_at = now()
  returning id into v_survey;

  -- 0 dates
  select id into v_q from survey_questions where survey_id = v_survey and position = 0;
  if v_q is null then
    insert into survey_questions (survey_id, position, type, prompt, required, min_selections)
    values (v_survey, 0, 'multi', 'Choose at least three dates that work for you.', true, 3)
    returning id into v_q;
  else
    update survey_questions set type = 'multi', required = true, min_selections = 3,
      prompt = 'Choose at least three dates that work for you.'
    where id = v_q;
  end if;
  v_i := 0;
  foreach v_label in array v_dates loop
    if not exists (select 1 from survey_options where question_id = v_q and label = v_label) then
      insert into survey_options (question_id, position, label) values (v_q, v_i, v_label);
    else
      update survey_options set position = v_i where question_id = v_q and label = v_label;
    end if;
    v_i := v_i + 1;
  end loop;

  -- 1 summer team
  select id into v_q from survey_questions where survey_id = v_survey and position = 1;
  if v_q is null then
    insert into survey_questions (survey_id, position, type, prompt, required)
    values (v_survey, 1, 'single', 'Did you play for a team this last summer in PCAL or in the high-school league? Please indicate below.', true)
    returning id into v_q;
  else
    update survey_questions set type = 'single', required = true,
      prompt = 'Did you play for a team this last summer in PCAL or in the high-school league? Please indicate below.'
    where id = v_q;
  end if;
  v_i := 0;
  foreach v_label in array v_teams loop
    if not exists (select 1 from survey_options where question_id = v_q and label = v_label) then
      insert into survey_options (question_id, position, label) values (v_q, v_i, v_label);
    else
      update survey_options set position = v_i where question_id = v_q and label = v_label;
    end if;
    v_i := v_i + 1;
  end loop;

  -- 2 name
  select id into v_q from survey_questions where survey_id = v_survey and position = 2;
  if v_q is null then
    insert into survey_questions (survey_id, position, type, prompt, required)
    values (v_survey, 2, 'text', 'Please share your name so we make sure we contact you if we have a tournament.', true);
  else
    update survey_questions set type = 'text', required = true,
      prompt = 'Please share your name so we make sure we contact you if we have a tournament.'
    where id = v_q;
  end if;

  -- 3 email
  select id into v_q from survey_questions where survey_id = v_survey and position = 3;
  if v_q is null then
    insert into survey_questions (survey_id, position, type, prompt, required)
    values (v_survey, 3, 'text', 'Please share your email address if you want to be contacted for a tournament.', true);
  else
    update survey_questions set type = 'text', required = true,
      prompt = 'Please share your email address if you want to be contacted for a tournament.'
    where id = v_q;
  end if;

  -- 4 comments
  select id into v_q from survey_questions where survey_id = v_survey and position = 4;
  if v_q is null then
    insert into survey_questions (survey_id, position, type, prompt, required)
    values (v_survey, 4, 'text', 'Any comments, ideas, or suggestions?', false);
  else
    update survey_questions set type = 'text', required = false,
      prompt = 'Any comments, ideas, or suggestions?'
    where id = v_q;
  end if;
end $$;

commit;
