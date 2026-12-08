const { SecretsManagerClient, GetSecretValueCommand } = require('@aws-sdk/client-secrets-manager');

const client = new SecretsManagerClient({ region: 'us-east-1' });

async function loadSecrets() {
  try {
    const response = await client.send(
      new GetSecretValueCommand({
        SecretId: 'pavin-cafeteria/production',
      })
    );
    
    const secrets = JSON.parse(response.SecretString);
    
    // Inject into process.env
    Object.entries(secrets).forEach(([key, value]) => {
      if (!process.env[key]) {
        process.env[key] = value;
      }
    });
    
    console.log('✅ Secrets loaded from AWS Secrets Manager');
  } catch (err) {
    console.warn('⚠️ Could not load from Secrets Manager, using .env fallback:', err.message);
  }
}

module.exports = { loadSecrets };