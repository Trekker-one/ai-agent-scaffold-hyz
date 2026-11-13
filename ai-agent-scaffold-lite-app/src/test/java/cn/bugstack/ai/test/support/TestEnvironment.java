package cn.bugstack.ai.test.support;

/** Environment-only credentials for executable integration examples. */
public final class TestEnvironment {

    private TestEnvironment() {
    }

    public static String require(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) {
            throw new IllegalStateException("Missing environment variable " + name
                    + "; run the example with scripts/with-env.sh or configure your IDE environment.");
        }
        return value;
    }
}
