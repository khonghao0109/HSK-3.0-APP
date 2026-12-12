-- M3.7: additive ExerciseType value for the dictation (nghe chép chính tả)
-- exercise. Like 20261121090000_exercise_type_matching, ADD VALUE is alone in
-- this migration: the new value must not be used in the same transaction, so
-- the CHECK and trigger that name it live in the next migration.
-- PostgreSQL has no DROP VALUE: rollback is forward-fix only (runbook mục 47).
ALTER TYPE "ExerciseType" ADD VALUE 'dictation';
