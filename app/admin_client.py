
import os

from supabase import create_client


def get_admin_supabase():
    url = os.getenv("SUPABASE_URL")
    service_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")

    if not url or not service_key:
        raise RuntimeError(
            "Configuração administrativa do Supabase ausente."
        )

    return create_client(url, service_key)
