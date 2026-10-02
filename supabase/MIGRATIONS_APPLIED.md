# Histórico do banco

Este pacote contém 001, 002, 003 e uma cópia da 006 usada no endurecimento de estoque.

O banco de desenvolvimento utilizado durante a construção também recebeu as migrations 004 e 005 (estrutura complementar, views/RPCs e reforço de RLS). Como os arquivos exatos 004/005 não estavam presentes no ZIP recebido nesta revisão, **não foram reconstruídos por aproximação**.

Antes de criar um banco novo a partir deste repositório, exporte/adicione as versões exatas de 004 e 005 já aplicadas no projeto Supabase. Em banco existente, não reaplique migrations já executadas.
