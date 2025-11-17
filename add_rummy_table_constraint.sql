-- Add partial unique index to prevent multiple active sessions on same Rummy table
CREATE UNIQUE INDEX IF NOT EXISTS unique_active_rummy_table 
ON sessions (table_id, game_type) 
WHERE end_time IS NULL AND game_type = 'rummy';
