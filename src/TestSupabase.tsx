
import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase'

interface TestData {
  id: number
  message: string
}

export default function TestSupabase() {
  const [data, setData] = useState<TestData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    async function testConnection() {
      const { data, error } = await supabase
        .from('test_connection')
        .select('id, message')
        .limit(5)

      if (!active) return

      if (error) {
        setError(error.message)
      } else {
        setData(data ?? [])
      }

      setLoading(false)
    }

    testConnection()

    return () => {
      active = false
    }
  }, [])

  return (
    <div style={{ padding: '24px' }}>
      <h2>Supabase Connection Test</h2>

      {loading && <p>Connecting...</p>}

      {error && (
        <p style={{ color: 'red' }}>
          Connection failed: {error}
        </p>
      )}

      {!loading && !error && (
        <>
          <h3 style={{ color: 'green' }}>
            Successfully connected to Supabase!
          </h3>

          {data.length === 0 && (
            <p>The table was read successfully, but it contains no data.</p>
          )}

          {data.map((item) => (
            <p key={item.id}>{item.message}</p>
          ))}
        </>
      )}
    </div>
  )
}
