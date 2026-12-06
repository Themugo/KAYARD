
BEGIN
 IF TG_OP <> 'INSERT' THEN
   RAISE EXCEPTION 'audit_logs is append-only';
 END IF;
 RETURN NEW;
END; 