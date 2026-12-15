-- Tên trang thực sự sau khi đi theo chuyển hướng (vd. "Luis_Suárez" → "Luis Suárez (Uruguayan footballer)"),
-- để lần sau hỏi "có đổi không" thẳng vào trang đích.
alter table source_revisions add column resolved_title text;
