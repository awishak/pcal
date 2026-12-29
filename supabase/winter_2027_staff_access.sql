-- PCAL 2027 winter tournament: let the team reps and the registrars read the
-- answers at /winterresults.
--
-- Run AFTER surveys_schema.sql and winter_2027_dates.sql. Safe to run again.
--
-- survey_export only answers the survey's owner. This adds one function for
-- this one survey that also answers anyone holding one of these roles:
--   commissioner, admin, team_rep, registrar
-- Andrew Sharkawy comes in as a registrar. Nobody else gets in, and the
-- answers are still not readable without a login.
--
-- The roles are read through resolve_current_user_roles(), the same call the
-- app makes at login, so this file does not depend on how user_roles is laid
-- out. The answer comes back in the same shape as survey_export, so the page
-- and the CSV buttons read it the same way.

create or replace function winter_2027_export()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_poll  surveys;
  v_roles jsonb;
  v_ok    boolean := false;
begin
  if auth.uid() is null then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;

  select * into v_poll from surveys where slug = 'winter-2027';
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;

  if v_poll.created_by is not distinct from auth.uid() then
    v_ok := true;
  else
    select jsonb_agg(to_jsonb(r)) into v_roles from resolve_current_user_roles() r;
    v_ok := coalesce(jsonb_path_exists(
      coalesce(v_roles, '[]'::jsonb),
      '$.** ? (@.role == "commissioner" || @.role == "admin" || @.role == "team_rep" || @.role == "registrar")'
    ), false);
  end if;

  if not v_ok then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'slug',      v_poll.slug,
    'title',     v_poll.title,
    'anonymous', v_poll.anonymous,
    'questions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', q.id, 'position', q.position, 'prompt', q.prompt, 'type', q.type
      ) order by q.position)
      from survey_questions q where q.survey_id = v_poll.id
    ), '[]'::jsonb),
    'responses', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',         r.id,
        'created_at', r.created_at,
        'answers', coalesce((
          select jsonb_object_agg(s.question_id::text, s.value)
          from (
            select
              a.question_id,
              jsonb_build_object(
                'labels', coalesce(
                  jsonb_agg(o.label order by a.rank nulls last, o.position)
                    filter (where a.option_id is not null),
                  '[]'::jsonb),
                'text',   max(a.text_value),
                'rating', max(a.rating_value)
              ) as value
            from survey_answers a
            left join survey_options o on o.id = a.option_id
            where a.response_id = r.id
            group by a.question_id
          ) s
        ), '{}'::jsonb)
      ) order by r.created_at)
      from survey_responses r where r.survey_id = v_poll.id
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function winter_2027_export() from public;
grant execute on function winter_2027_export() to authenticated;
