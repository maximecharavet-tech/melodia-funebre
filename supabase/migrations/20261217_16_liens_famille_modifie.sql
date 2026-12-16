-- Questionnaire de la famille : date de la dernière réponse écrite par la famille.
-- Sert à prévenir l'agence quand la famille modifie après avoir transmis
-- (« Transmettre la mise à jour »), et à l'afficher sur la fiche du dossier.
-- Additive et rejouable.
alter table public.pro_liens_famille add column if not exists modifie_le timestamptz;

comment on column public.pro_liens_famille.modifie_le is 'Dernière réponse écrite par la famille (route publique /api/pro/famille).';
