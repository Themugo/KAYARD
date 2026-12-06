
declare v_count integer; v_added boolean := false;
begin
  if p_idea is null or p_user is null then raise exception 'Idea and user are required'; end if;
  insert into innovation_idea_votes(idea_id,user_id) values(p_idea,p_user) on conflict do nothing;
  get diagnostics v_added = row_count;
  if v_added then
    update innovation_ideas set vote_count = vote_count + 1, updated_at=now() where id=p_idea;
  end if;
  select vote_count into v_count from innovation_ideas where id=p_idea;
  if v_count is null then raise exception 'Idea not found'; end if;
  return jsonb_build_object('ideaId',p_idea,'voteCount',v_count,'voted',v_added);
end; 