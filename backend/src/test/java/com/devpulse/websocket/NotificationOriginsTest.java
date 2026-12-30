package com.devpulse.websocket;

import com.devpulse.config.WebSocketConfig;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.StompWebSocketEndpointRegistration;
import org.springframework.web.socket.config.annotation.SockJsServiceRegistration;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class NotificationOriginsTest {
    private final WebSocketConfig config = new WebSocketConfig(null, null, null);
    private final StompEndpointRegistry registry = mock(StompEndpointRegistry.class);
    private final StompWebSocketEndpointRegistration endpoint = mock(StompWebSocketEndpointRegistration.class);

    @BeforeEach
    void setUp() {
        when(registry.addEndpoint("/ws")).thenReturn(endpoint);
        when(endpoint.addInterceptors(any())).thenReturn(endpoint);
        when(endpoint.setAllowedOrigins(any(String[].class))).thenReturn(endpoint);
        var sockJs = mock(SockJsServiceRegistration.class);
        when(endpoint.withSockJS()).thenReturn(sockJs);
        when(sockJs.setHttpMessageCacheSize(32)).thenReturn(sockJs);
        when(sockJs.setDisconnectDelay(5000)).thenReturn(sockJs);
    }

    @Test
    void enablesBothDocumentedLoopbackHostsAndTheConfiguredPublicOrigin() {
        register("", "https://orbita.example.test:8443");
        verify(endpoint).setAllowedOrigins("http://localhost:3001", "http://localhost:3000",
                "http://127.0.0.1:3001", "http://127.0.0.1:3000", "https://orbita.example.test:8443");
    }

    @Test
    void explicitListOverridesPublicOriginAndLocalDefaults() {
        register(" https://one.example.test/ , https://two.example.test ", "https://ignored.example.test");
        verify(endpoint).setAllowedOrigins("https://one.example.test", "https://two.example.test");
    }

    @Test
    void enablesTheDocumentedDefaultsWithNoOverride() {
        register("", "");
        verify(endpoint).setAllowedOrigins("http://localhost:3001", "http://localhost:3000",
                "http://127.0.0.1:3001", "http://127.0.0.1:3000");
    }

    @Test
    void rejectsNonOriginValues() {
        assertThrows(IllegalArgumentException.class, () -> register("*", ""));
        assertThrows(IllegalArgumentException.class, () -> register(",", ""));
        assertThrows(IllegalArgumentException.class, () -> register("", "//orbita.example.test"));
        assertThrows(IllegalArgumentException.class, () -> register("", "ftp://orbita.example.test"));
        assertThrows(IllegalArgumentException.class, () -> register("", "https://name@example.test"));
        assertThrows(IllegalArgumentException.class, () -> register("", "https://orbita.example.test/a"));
        assertThrows(IllegalArgumentException.class, () -> register("", "https://orbita.example.test/?a=b"));
        assertThrows(IllegalArgumentException.class, () -> register("", "https://orbita.example.test/#a"));
    }

    private void register(String allowed, String publicOrigin) {
        ReflectionTestUtils.setField(config, "configuredOrigins", allowed);
        ReflectionTestUtils.setField(config, "publicOrigin", publicOrigin);
        config.registerStompEndpoints(registry);
    }
}
